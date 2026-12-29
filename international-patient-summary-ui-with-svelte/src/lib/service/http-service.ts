// IpsService against the backend, international-patient-summary-service-with-axum
// (its spec §4), for spec §6.9. Every call carries the bearer token the caller
// supplies (its §6.1), asks for no caching, and sends no cookies. Patient data
// goes only to the service the person signed in to, and is kept in memory only.
import { parseText } from '../fhir/parse.ts';
import { compactRawJson } from '../export/json.ts';
import {
	isServiceId,
	listingOf,
	ServiceError,
	type IpsService,
	type StoredSummary,
	type SummaryListing
} from './service.ts';

/** The backend's FHIR media type (its S-API-4). */
export const FHIR_JSON = 'application/fhir+json';

/** The page size a list asks for: the backend's most (its S-API-8). */
export const PAGE_SIZE = 100;

/** The most pages a list follows, so a misbehaving service cannot loop it forever. */
export const MAX_PAGES = 100;

export interface HttpServiceOptions {
	/** The service root, `https://…` (or loopback `http://` in development). */
	base: string;
	/** The current access token, or undefined when signed out (the call is then a 401). */
	token: () => Promise<string | undefined>;
	/** Allow `http://localhost` and `http://127.0.0.1` (development only, F-LOAD-3). */
	allowHttpLoopback?: boolean;
	fetch?: typeof fetch;
	/** Optional abort signal cancelled when the session signs out. */
	signal?: () => AbortSignal | undefined;
}

type Json = Record<string, unknown>;

/** The root as a URL, refused unless it is HTTPS or (when allowed) loopback HTTP. */
export function serviceRoot(base: string, allowHttpLoopback = false): URL {
	const url = new URL(base);
	const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	if (url.protocol !== 'https:' && !(allowHttpLoopback && url.protocol === 'http:' && loopback))
		throw new ServiceError(0, 'insecure_service_url');
	if (!url.pathname.endsWith('/')) url.pathname += '/';
	return url;
}

export class HttpService implements IpsService {
	readonly #root: URL;
	readonly #token: () => Promise<string | undefined>;
	readonly #fetch: typeof fetch;
	readonly #signal?: () => AbortSignal | undefined;

	constructor(options: HttpServiceOptions) {
		this.#root = serviceRoot(options.base, options.allowHttpLoopback);
		this.#token = options.token;
		this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
		this.#signal = options.signal;
	}

	async create(bundle: unknown, rawJson?: string): Promise<StoredSummary> {
		const response = await this.#call('fhir/Bundle', {
			method: 'POST',
			body: rawJson ? compactRawJson(rawJson) : JSON.stringify(bundle),
			headers: { 'content-type': FHIR_JSON }
		});
		return storedResponse(response);
	}

	async read(id: string): Promise<StoredSummary> {
		// The service answers any id it never issued with a 404 (its S-API-5); so does this,
		// without sending anything.
		if (!isServiceId(id)) throw new ServiceError(404, 'not_found');
		return storedResponse(await this.#call(`fhir/Bundle/${id}`));
	}

	async remove(id: string): Promise<void> {
		if (!isServiceId(id)) throw new ServiceError(404, 'not_found');
		await this.#call(`fhir/Bundle/${id}`, { method: 'DELETE' });
	}

	/** Every stored document, newest first, following the service's `next` links. */
	async list(): Promise<SummaryListing[]> {
		const { summaries, truncated } = await this.listWithStatus();
		if (truncated) throw new ServiceError(0, 'incomplete_list');
		return summaries;
	}

	/** The service screen can display a partial list alongside a warning. */
	async listWithStatus(): Promise<{ summaries: SummaryListing[]; truncated: boolean }> {
		const out: SummaryListing[] = [];
		let path: string | undefined = `fhir/Bundle?_count=${PAGE_SIZE}`;
		for (let page = 0; path && page < MAX_PAGES; page++) {
			const bundle = (await jsonBody(await this.#call(path))) as Json;
			for (const entry of Array.isArray(bundle.entry) ? (bundle.entry as Json[]) : []) {
				const resource = entry.resource as Json | undefined;
				if (resource && typeof resource.id === 'string') out.push(listingOf(resource.id, resource));
			}
			path = nextPath(bundle, this.#root);
		}
		return { summaries: out, truncated: !!path };
	}

	/** One request, answered or turned into the service's problem as a ServiceError. */
	async #call(path: string, init: RequestInit = {}): Promise<Response> {
		const token = await this.#token();
		// Never transmit patient data or identifiers unauthenticated when signed out / expired.
		if (!token) throw new ServiceError(401, 'signed_out');
		const headers = new Headers(init.headers);
		headers.set('accept', `${FHIR_JSON}, application/problem+json`);
		headers.set('authorization', `Bearer ${token}`);
		let response: Response;
		try {
			response = await this.#fetch(new URL(path, this.#root), {
				...init,
				headers,
				cache: 'no-store',
				credentials: 'omit',
				redirect: 'error',
				referrerPolicy: 'no-referrer',
				signal: init.signal ?? this.#signal?.()
			});
		} catch {
			throw new ServiceError(0, 'unreachable');
		}
		if (!response.ok) throw await problem(response);
		return response;
	}
}

async function jsonBody(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		throw new ServiceError(502, 'not_a_bundle');
	}
}

async function storedResponse(response: Response): Promise<StoredSummary> {
	let rawJson: string;
	let body: unknown;
	try {
		rawJson = new TextDecoder('utf-8', { fatal: true }).decode(await response.arrayBuffer());
		body = parseText(rawJson, { mimeType: FHIR_JSON }).data;
	} catch {
		throw new ServiceError(502, 'not_a_bundle');
	}
	return { ...stored(body), rawJson };
}

function stored(body: unknown): StoredSummary {
	const bundle = body as Json;
	if (typeof bundle?.id !== 'string') throw new ServiceError(502, 'not_a_bundle');
	return { id: bundle.id, bundle };
}

/** The `next` link of a searchset, as a path under the root, or undefined. */
function nextPath(bundle: Json, root: URL): string | undefined {
	const links = Array.isArray(bundle.link) ? (bundle.link as Json[]) : [];
	const url = links.find((l) => l.relation === 'next')?.url;
	if (typeof url !== 'string') return undefined;
	// The backend emits root-relative `/fhir/Bundle?...`; if mounted behind a
	// reverse-proxy subpath (e.g. `https://ips.example/api/`), keep it under root.
	const normalized =
		root.pathname !== '/' && /^\/fhir\/Bundle(?:\?|$)/.test(url) ? url.slice(1) : url;
	let next: URL;
	try {
		next = new URL(normalized, root);
	} catch {
		return undefined;
	}
	// Never follow a link off the service or outside its /fhir/Bundle collection.
	if (next.origin !== root.origin || !next.pathname.startsWith(`${root.pathname}fhir/Bundle`))
		return undefined;
	return next.pathname.slice(root.pathname.length) + next.search;
}

/** The service's RFC 9457 problem (`code`, `errors[0].pointer`), or the status alone. */
async function problem(response: Response): Promise<ServiceError> {
	let code = 'http_error';
	let pointer: string | undefined;
	try {
		const body = (await response.json()) as { code?: unknown; errors?: { pointer?: unknown }[] };
		if (typeof body.code === 'string') code = body.code;
		const first = body.errors?.[0]?.pointer;
		if (typeof first === 'string') pointer = first;
	} catch {
		// Not JSON: the status says enough.
	}
	return new ServiceError(response.status, code, pointer);
}
