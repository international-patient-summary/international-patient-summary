// The session with the person's own service (spec §6.10): the access key, the
// stored summaries, and the one open in the viewer. Like the tour's, it lives
// only in memory: the key is never stored, and a reload signs out.
import { LoadError } from './fhir/parse.ts';
import { loadFile } from './fhir/load.ts';
import { serviceConfig, type ServiceConfig } from './service/config.ts';
import { HttpService } from './service/http-service.ts';
import { listingOf, ServiceError, type SummaryListing } from './service/service.ts';
import { viewer, type ViewerError } from './state.svelte.ts';

/** What went wrong, as an i18n key under `service.errors.`. */
export type RemoteError =
	| 'badKey'
	| 'expired'
	| 'forbidden'
	| 'notFound'
	| 'refused'
	| 'writeTimeout'
	| 'unreachable'
	| 'unreadable'
	| 'service'
	| 'tooLarge';

/** The shape of a service access key (its S-AUTH-2): prefix, id, secret. */
const ACCESS_KEY = /^ips_[0-9a-f]{32}_[0-9a-f]{62}$/;

export function errorKey(error: unknown): RemoteError {
	if (error instanceof LoadError) return error.key === 'tooLarge' ? 'tooLarge' : 'unreadable';
	if (!(error instanceof ServiceError)) return 'service';
	switch (error.status) {
		case 0:
			return 'unreachable';
		case 401:
			return 'expired';
		case 403:
			return 'forbidden';
		case 404:
			return 'notFound';
		case 504:
			return 'writeTimeout';
		case 413:
			return 'tooLarge';
		case 415:
		case 422:
			return 'refused';
		default:
			return 'service';
	}
}

export class RemoteSession {
	/** The access key while signed in; in memory only. */
	#key = $state.raw<string | undefined>(undefined);
	listNotice = $state<'truncated' | 'storedRefreshFailed' | 'deletedRefreshFailed' | undefined>(
		undefined
	);
	summaries = $state.raw<SummaryListing[]>([]);
	busy = $state(false);
	error = $state<RemoteError | undefined>(undefined);
	/** Why the last stored summary opened here could not be shown (F-SIGN-5). */
	openErrors = $state.raw<ViewerError[]>([]);
	/**
	 * What the last "Save to service" did, and for which loaded document, so its
	 * confirmation or error shows only beside that document (F-SIGN-7).
	 */
	saveResult = $state.raw<{ for: WeakRef<object>; id?: string; error?: RemoteError } | undefined>(
		undefined
	);
	#service: HttpService | undefined;
	/** Monotonic session generation; bumped on sign-out so stale calls cannot resurrect state. */
	#generation = 0;
	/** Active session abort controller, cancelled on sign-out or expiry. */
	#controller: AbortController | undefined;
	/** Count of concurrent operations in flight so overlapping calls do not clobber `busy`. */
	#inFlight = 0;

	constructor(
		readonly config: ServiceConfig | undefined,
		private readonly fetchImpl?: typeof fetch
	) {}

	get signedIn(): boolean {
		return !!this.#key;
	}

	/**
	 * Sign in with the access key (F-SIGN-1): it is kept only if the service
	 * accepts it, which listing the summaries shows.
	 */
	async signIn(entered: string): Promise<boolean> {
		const key = entered.trim();
		this.#clearSession();
		if (!this.config || !ACCESS_KEY.test(key)) {
			this.error = 'badKey';
			return false;
		}
		const gen = this.#generation;
		const controller = new AbortController();
		this.#controller = controller;
		this.#beginBusy();
		try {
			const service = new HttpService({
				base: this.config.serviceUrl,
				token: async () => (gen === this.#generation ? key : undefined),
				// The service listens only on the person's own computer, over loopback.
				allowHttpLoopback: true,
				fetch: this.fetchImpl,
				signal: () => controller.signal
			});
			const { summaries, truncated } = await service.listWithStatus();
			if (gen !== this.#generation) return false;
			this.#service = service;
			this.#key = key;
			this.summaries = summaries;
			this.listNotice = truncated ? 'truncated' : undefined;
			return true;
		} catch (error) {
			if (gen === this.#generation) {
				const why = errorKey(error);
				this.error = why === 'expired' ? 'badKey' : why;
			}
			return false;
		} finally {
			this.#endBusy();
		}
	}

	async #updateList(
		gen: number,
		committed?: 'storedRefreshFailed' | 'deletedRefreshFailed'
	): Promise<void> {
		try {
			const { summaries, truncated } = await this.#require().listWithStatus();
			if (gen !== this.#generation) return;
			this.summaries = summaries;
			this.listNotice = truncated ? 'truncated' : undefined;
		} catch (error) {
			if (!committed || errorKey(error) === 'expired') throw error;
			if (gen === this.#generation) this.listNotice = committed;
		}
	}

	refresh(): Promise<void> {
		return this.#run((gen) => this.#updateList(gen));
	}

	/** Open a stored summary. A failure, or an answer that comes too late, leaves Home as it is. */
	open(listing: SummaryListing): Promise<void> {
		const turn = viewer.claim();
		return this.#run(async (gen) => {
			const { bundle, rawJson } = await this.#require().read(listing.id);
			if (gen !== this.#generation || !viewer.isCurrent(turn)) return;
			// Said here, not left for Home to show.
			this.openErrors = viewer.replace({
				data: bundle,
				rawJson,
				format: 'json',
				source: { kind: 'service', name: listing.patient ?? listing.title ?? listing.id }
			});
		}, false);
	}

	remove(id: string): Promise<void> {
		return this.#run(async (gen) => {
			await this.#require().remove(id);
			if (gen !== this.#generation) return;
			this.summaries = this.summaries.filter((summary) => summary.id !== id);
			await this.#updateList(gen, 'deletedRefreshFailed');
		});
	}

	/** Read `file` as JSON or YAML and store it; the service checks it is an IPS. */
	store(file: File): Promise<void> {
		return this.#run(async (gen) => {
			const { data, rawJson } = await loadFile(file);
			if (gen !== this.#generation) return;
			const created = await this.#require().create(data, rawJson);
			if (gen !== this.#generation) return;
			this.summaries = [listingOf(created.id, created.bundle), ...this.summaries];
			await this.#updateList(gen, 'storedRefreshFailed');
		});
	}

	/** "Save to service" (F-SIGN-7): store the document as it was loaded. */
	async save(loaded: { data: unknown; rawJson?: string }): Promise<void> {
		const gen = this.#generation;
		this.saveResult = undefined;
		let id: string | undefined;
		let expiredInRun = false;
		await this.#run(
			async (runGen) => {
				const created = await this.#require().create(loaded.data, loaded.rawJson);
				if (runGen !== this.#generation) return;
				id = created.id;
				this.summaries = [listingOf(id, created.bundle), ...this.summaries];
				await this.#updateList(runGen, 'storedRefreshFailed');
			},
			true,
			() => {
				expiredInRun = true;
			}
		);
		const expectedGen = expiredInRun ? gen + 1 : gen;
		if (expectedGen !== this.#generation) return;
		this.saveResult = { for: new WeakRef(loaded), id, error: id ? undefined : this.error };
		// Said beside the document, so not on the service page too, unless the session ended.
		if (!expiredInRun) this.error = undefined;
	}

	signOut(): void {
		this.#clearSession();
		viewer.clear();
	}

	#clearSession(): void {
		this.listNotice = undefined;
		this.#generation++;
		this.#controller?.abort();
		this.#controller = undefined;
		this.saveResult = undefined;
		this.#key = undefined;
		this.#service = undefined;
		this.summaries = [];
		this.error = undefined;
		this.openErrors = [];
		if (viewer.loaded?.source.kind === 'service') viewer.clear();
	}

	#require(): HttpService {
		if (!this.#service) throw new ServiceError(401, 'signed_out');
		return this.#service;
	}

	#beginBusy(): void {
		this.#inFlight++;
		this.busy = true;
	}

	#endBusy(): void {
		this.#inFlight = Math.max(0, this.#inFlight - 1);
		this.busy = this.#inFlight > 0;
	}

	async #run(
		task: (gen: number) => Promise<unknown>,
		clearError = true,
		onExpired?: () => void
	): Promise<void> {
		const gen = this.#generation;
		this.#beginBusy();
		try {
			if (clearError) this.error = undefined;
			if (clearError) this.openErrors = [];
			await task(gen);
			if (gen === this.#generation) this.error = undefined;
		} catch (error) {
			if (gen !== this.#generation) return;
			// A write may have committed before the service returned 504.
			// Refresh once, without replaying the write or claiming it succeeded.
			let why = errorKey(error);
			if (why === 'writeTimeout') {
				this.listNotice = undefined;
				try {
					await this.#updateList(gen);
				} catch (refreshError) {
					if (errorKey(refreshError) === 'expired') why = 'expired';
				}
				if (gen !== this.#generation) return;
			}
			this.error = why;
			// A key the service no longer accepts ends the session: clear PHI.
			if (this.error === 'expired') {
				this.#clearSession();
				this.error = 'expired';
				onExpired?.();
			}
		} finally {
			this.#endBusy();
		}
	}
}

/**
 * The tab's one session, shared by `/service/` and the viewer's "Save to
 * service", and kept across navigation within the app (never stored).
 */
export const remote = new RemoteSession(serviceConfig());
