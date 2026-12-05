// The session with the backend service (spec §6.10): who is signed in, the
// stored summaries, and the one open in the viewer. Like the tour's, it lives
// only in memory: the access token is never stored, and a reload signs out.
// Only the pending sign-in survives the provider's redirect (oidc.ts).
import { LoadError } from './fhir/parse.ts';
import { loadFile } from './fhir/load.ts';
import type { ServiceConfig } from './service/config.ts';
import { HttpService } from './service/http-service.ts';
import {
	beginSignIn,
	currentToken,
	finishSignIn,
	refreshSession,
	signOutHref,
	OidcError,
	type OidcConfig,
	type OidcDeps,
	type OidcSession
} from './service/oidc.ts';
import { ServiceError, type SummaryListing } from './service/service.ts';
import { viewer, type ViewerError } from './state.svelte.ts';
import { dev } from '$app/env';
import { resolve } from '$app/paths';
import { serviceConfig } from './service/config.ts';

/** What went wrong, as an i18n key under `service.errors.`. */
export type RemoteError =
	| OidcError['key']
	| 'expired'
	| 'forbidden'
	| 'notFound'
	| 'refused'
	| 'unreachable'
	| 'unreadable'
	| 'service';

export function errorKey(error: unknown): RemoteError {
	if (error instanceof OidcError) return error.key;
	if (error instanceof LoadError) return 'unreadable';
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
		case 413:
		case 415:
		case 422:
			return 'refused';
		default:
			return 'service';
	}
}

export class RemoteSession {
	session = $state.raw<OidcSession | undefined>(undefined);
	summaries = $state.raw<SummaryListing[]>([]);
	busy = $state(false);
	error = $state<RemoteError | undefined>(undefined);
	/** Why the last stored summary opened here could not be shown (F-SIGN-5). */
	openErrors = $state.raw<ViewerError[]>([]);
	/**
	 * What the last "Save to service" did, and for which loaded document, so its
	 * confirmation or error shows only beside that document (F-SIGN-7).
	 */
	saveResult = $state.raw<{ for: unknown; id?: string; error?: RemoteError } | undefined>(
		undefined
	);
	#service: HttpService | undefined;
	/** The one renewal in flight, so concurrent calls share it. */
	#renewing: Promise<string | undefined> | undefined;
	/** Monotonic session generation; bumped on sign-out so stale calls cannot resurrect state. */
	#generation = 0;
	/** Active session abort controller, cancelled on sign-out or expiry. */
	#controller: AbortController | undefined;
	/** Count of concurrent operations in flight so overlapping calls do not clobber `busy`. */
	#inFlight = 0;

	constructor(
		readonly config: ServiceConfig | undefined,
		readonly redirectUri: () => string,
		private readonly deps: () => OidcDeps,
		private readonly allowHttpLoopback = false
	) {}

	get signedIn(): boolean {
		return !!this.session;
	}

	#oidc(): OidcConfig {
		if (!this.config) throw new OidcError('signInFailed');
		return {
			issuer: this.config.issuer,
			clientId: this.config.clientId,
			redirectUri: this.redirectUri(),
			allowHttpLoopback: this.allowHttpLoopback
		};
	}

	/** The provider's sign-in address to send the browser to, or undefined on failure. */
	async signInHref(): Promise<string | undefined> {
		this.#beginBusy();
		try {
			this.error = undefined;
			return await beginSignIn(this.#oidc(), this.deps());
		} catch (error) {
			this.error = errorKey(error);
			return undefined;
		} finally {
			this.#endBusy();
		}
	}

	/** Finish the sign-in the provider has sent the browser back from, then list. */
	async completeSignIn(url: URL, now: () => number = Date.now): Promise<void> {
		const gen = this.#generation;
		this.#beginBusy();
		try {
			const session = await finishSignIn(this.#oidc(), url, this.deps(), now);
			if (gen !== this.#generation) return;
			const controller = new AbortController();
			this.#controller = controller;
			this.session = session;
			this.#service = new HttpService({
				base: this.config!.serviceUrl,
				token: () => this.#token(now, gen),
				allowHttpLoopback: this.allowHttpLoopback,
				fetch: this.deps().fetch,
				signal: () => controller.signal
			});
			this.error = undefined;
		} catch (error) {
			if (gen === this.#generation) this.error = errorKey(error);
		} finally {
			this.#endBusy();
		}
		if (gen === this.#generation && this.session) await this.refresh();
	}

	refresh(): Promise<void> {
		return this.#run(async (gen) => {
			const summaries = await this.#require().list();
			if (gen === this.#generation) this.summaries = summaries;
		});
	}

	open(listing: SummaryListing): Promise<void> {
		return this.#run(async (gen) => {
			const { bundle, rawJson } = await this.#require().read(listing.id);
			if (gen !== this.#generation) return;
			this.openErrors = [];
			const shown = viewer.open({
				data: bundle,
				rawJson,
				format: 'json',
				source: { kind: 'service', name: listing.patient ?? listing.title ?? listing.id }
			});
			if (shown) return;
			// Said here, not left for Home to show.
			this.openErrors = viewer.errors;
			viewer.clear();
		}, false);
	}

	remove(id: string): Promise<void> {
		return this.#run(async (gen) => {
			await this.#require().remove(id);
			if (gen !== this.#generation) return;
			const summaries = await this.#require().list();
			if (gen === this.#generation) this.summaries = summaries;
		});
	}

	/** Read `file` as JSON or YAML and store it; the service checks it is an IPS. */
	store(file: File): Promise<void> {
		return this.#run(async (gen) => {
			const { data, rawJson } = await loadFile(file);
			if (gen !== this.#generation) return;
			await this.#require().create(data, rawJson);
			if (gen !== this.#generation) return;
			const summaries = await this.#require().list();
			if (gen === this.#generation) this.summaries = summaries;
		});
	}

	/** "Save to service" (F-SIGN-7): store the document as it was loaded. */
	async save(loaded: { data: unknown; rawJson?: string }): Promise<void> {
		const gen = this.#generation;
		this.saveResult = undefined;
		let id: string | undefined;
		await this.#run(async (runGen) => {
			const created = await this.#require().create(loaded.data, loaded.rawJson);
			if (runGen !== this.#generation) return;
			id = created.id;
			try {
				const summaries = await this.#require().list();
				if (runGen === this.#generation) this.summaries = summaries;
			} catch {
				// The document was already saved; keep its confirmation without masking it.
			}
		});
		if (gen === this.#generation)
			this.saveResult = { for: loaded, id, error: id ? undefined : this.error };
	}

	/**
	 * Sign out here and at the provider (F-SIGN-9): end this session, and answer
	 * the provider's sign-out address to send the browser to, if it has one.
	 */
	async signOutEverywhere(): Promise<string | undefined> {
		const session = this.session;
		this.signOut();
		if (!this.config || !session) return undefined;
		return signOutHref(this.#oidc(), session, this.deps().fetch);
	}

	signOut(): void {
		this.#generation++;
		this.#controller?.abort();
		this.#controller = undefined;
		this.#renewing = undefined;
		this.saveResult = undefined;
		this.session = undefined;
		this.#service = undefined;
		this.summaries = [];
		this.error = undefined;
		this.openErrors = [];
		viewer.clear();
	}

	/**
	 * The access token while it is good; else one renewed with the refresh token
	 * (F-SIGN-8); else undefined, so the service call fails 401 and the session ends.
	 */
	async #token(now: () => number, gen: number): Promise<string | undefined> {
		if (gen !== this.#generation) return undefined;
		const token = currentToken(this.session, now());
		if (token || !this.session?.refreshToken) return token;
		this.#renewing ??= (async () => {
			const session = this.session;
			try {
				if (!session || gen !== this.#generation) return undefined;
				const renewed = await refreshSession(this.#oidc(), session, this.deps(), now);
				if (gen !== this.#generation) return undefined;
				this.session = renewed;
				return renewed.accessToken;
			} catch {
				return undefined;
			} finally {
				this.#renewing = undefined;
			}
		})();
		return this.#renewing;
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

	async #run(task: (gen: number) => Promise<unknown>, clearError = true): Promise<void> {
		const gen = this.#generation;
		this.#beginBusy();
		try {
			if (clearError) this.error = undefined;
			if (clearError) this.openErrors = [];
			await task(gen);
			if (gen === this.#generation) this.error = undefined;
		} catch (error) {
			if (gen !== this.#generation) return;
			this.error = errorKey(error);
			// An expired or refused token ends the session: clear PHI and sign in again.
			if (this.error === 'expired') {
				this.#generation++;
				this.#controller?.abort();
				this.#controller = undefined;
				this.#renewing = undefined;
				this.session = undefined;
				this.#service = undefined;
				this.summaries = [];
				this.openErrors = [];
				if (viewer.loaded?.source.kind === 'service') viewer.clear();
			}
		} finally {
			this.#endBusy();
		}
	}
}

/** Default browser dependencies for OIDC requests and PKCE state. */
export function browserOidcDeps(): OidcDeps {
	return {
		fetch: globalThis.fetch.bind(globalThis),
		storage: sessionStorage,
		random: (bytes) => crypto.getRandomValues(bytes)
	};
}

/**
 * The tab's one session, shared by `/service/` and the viewer's "Save to
 * service", and kept across navigation within the app (never stored).
 */
export const remote = new RemoteSession(
	serviceConfig(),
	// The page with a trailing slash, as it is served (trailingSlash 'always').
	() => `${location.origin}${resolve('/service').replace(/\/$/, '')}/`,
	browserOidcDeps,
	dev
);
