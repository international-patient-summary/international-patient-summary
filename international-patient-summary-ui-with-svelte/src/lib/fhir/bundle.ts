// Index a Bundle's entries and resolve references within it (spec §5, FHIR R4 §2.36.4.1).
//
// Resolution honors referring entry context:
// 1. Exact fullUrl ("urn:uuid:…" or an absolute URL); an absolute URL that does not
//    match any fullUrl never falls back to a different server's Type/id.
// 2. Relative "Type/id" (with optional "/_history/{vid}") resolved against the
//    referring entry's fullUrl base URL first, then unambiguous Type/id.
// 3. Two candidates are no answer: the reference stays unresolved, whatever the
//    entries' order.
import type { Bundle, FhirResource } from 'fhir/r4';

/** Rust str::trim and the service projection use Unicode White_Space. */
export const trimReference = (value: string) =>
	value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');

export interface IndexedEntry {
	resource: FhirResource;
	fullUrl?: string;
}

export interface BundleIndex {
	byFullUrl: Map<string, { resource: FhirResource; fullUrl: string }>;
	byTypeId: Map<string, IndexedEntry>;
	fullUrlOf: (resource: FhirResource) => string | undefined;
	resolve: (
		reference: string | undefined,
		fromFullUrl?: string,
		fromResource?: FhirResource
	) => IndexedEntry | undefined;
}

const TYPE_ID = /(?:^|\/)([A-Z][A-Za-z]+)\/([A-Za-z0-9\-.]{1,64})(?:\/_history\/([^/]+))?$/;

/** "Type/id" from a reference or fullUrl, or undefined when it has none. */
export function typeIdOf(reference: string): string | undefined {
	const match = TYPE_ID.exec(reference);
	return match ? `${match[1]}/${match[2]}` : undefined;
}

export function versionIdOf(reference: string): string | undefined {
	const match = TYPE_ID.exec(reference);
	return match?.[3];
}

/** The REST base URL of an HTTP(S) fullUrl ending in `/Type/id`, or undefined. */
export function baseUrlOf(fullUrl: string | undefined): string | undefined {
	if (!fullUrl || !/^https?:\/\//i.test(fullUrl)) return undefined;
	const match = TYPE_ID.exec(fullUrl);
	if (!match) return undefined;
	const idx = fullUrl.lastIndexOf(`/${match[1]}/${match[2]}`);
	return idx > 0 ? fullUrl.slice(0, idx) : undefined;
}

function matchesVersion(entry: IndexedEntry, versionId: string | undefined): boolean {
	if (!versionId) return true;
	return entry.resource.meta?.versionId === versionId;
}

/** The candidates of the requested version: none, one, or too many to choose from. */
function matching<T extends IndexedEntry>(candidates: T[] | undefined, versionId?: string): T[] {
	return candidates?.filter((item) => matchesVersion(item, versionId)) ?? [];
}

export function indexBundle(bundle: Bundle): BundleIndex {
	const byFullUrl = new Map<string, { resource: FhirResource; fullUrl: string }>();
	const byFullUrlList = new Map<string, { resource: FhirResource; fullUrl: string }[]>();
	const byTypeId = new Map<string, IndexedEntry>();
	const byTypeIdList = new Map<string, IndexedEntry[]>();
	// Each entry's resource and its fullUrl, the base its own references resolve under.
	const fullUrlOf = new WeakMap<object, string>();
	const containers = new WeakMap<object, FhirResource>();

	function addTypeId(key: string, entry: IndexedEntry) {
		if (!byTypeId.has(key)) byTypeId.set(key, entry);
		const list = byTypeIdList.get(key);
		if (list) list.push(entry);
		else byTypeIdList.set(key, [entry]);
	}

	for (const entry of bundle.entry ?? []) {
		const resource = entry?.resource as FhirResource | undefined;
		if (!resource || typeof resource !== 'object') continue;
		const fullUrl = typeof entry.fullUrl === 'string' ? entry.fullUrl : undefined;
		if ('contained' in resource && Array.isArray(resource.contained)) {
			for (const child of resource.contained) {
				if (!child || typeof child !== 'object') continue;
				containers.set(child, resource);
				if (fullUrl) fullUrlOf.set(child, fullUrl);
			}
		}
		if (fullUrl) {
			fullUrlOf.set(resource, fullUrl);
			const record = { resource, fullUrl };
			byFullUrl.set(fullUrl, record);
			const list = byFullUrlList.get(fullUrl);
			if (list) list.push(record);
			else byFullUrlList.set(fullUrl, [record]);
		}
		const resourceKey =
			typeof resource.resourceType === 'string' && typeof resource.id === 'string'
				? `${resource.resourceType}/${resource.id}`
				: undefined;
		if (resourceKey) addTypeId(resourceKey, { resource, fullUrl });
		const urlKey = fullUrl && typeIdOf(fullUrl);
		if (urlKey && urlKey !== resourceKey) addTypeId(urlKey, { resource, fullUrl });
	}

	function resolve(
		reference: string | undefined,
		fromFullUrl?: string,
		fromResource?: FhirResource
	): IndexedEntry | undefined {
		if (!reference || typeof reference !== 'string') return undefined;
		reference = trimReference(reference);
		if (reference.startsWith('#') && reference.length > 1) {
			const targetId = reference.slice(1);
			const owner = fromResource && (containers.get(fromResource) ?? fromResource);
			const contained = (owner as { contained?: FhirResource[] } | undefined)?.contained;
			if (Array.isArray(contained)) {
				const hits = contained.filter(
					(item) => item && typeof item === 'object' && !Array.isArray(item) && item.id === targetId
				);
				if (hits.length === 1) return { resource: hits[0], fullUrl: fromFullUrl };
			}
			return undefined;
		}
		const versionId = versionIdOf(reference);
		const unversioned = versionId ? reference.replace(/\/_history\/[^/]+$/, '') : reference;

		// At each step: one candidate is the answer, several are no answer (never the
		// first), and none lets the next step try.
		const exact = matching(byFullUrlList.get(reference), versionId);
		if (exact.length > 0) return exact.length === 1 ? exact[0] : undefined;
		if (versionId) {
			const history = matching(byFullUrlList.get(unversioned), versionId);
			if (history.length > 0) return history.length === 1 ? history[0] : undefined;
		}
		// A suffix alone cannot turn a path or a malformed URL into a local reference.
		const key = typeIdOf(reference);
		if (!key || (unversioned !== key && unversioned !== '/' + key)) return undefined;

		// Relative reference: try the referring entry's server base first (FHIR R4 §2.36.4.1).
		const from = fromFullUrl ?? (fromResource ? fullUrlOf.get(fromResource) : undefined);
		const base = baseUrlOf(from);
		if (base) {
			const contextual = matching(byFullUrlList.get(`${base}/${key}`), versionId);
			if (contextual.length > 0) return contextual.length === 1 ? contextual[0] : undefined;
		}

		const candidates = matching(byTypeIdList.get(key), versionId);
		return candidates.length === 1 ? candidates[0] : undefined;
	}

	return { byFullUrl, byTypeId, fullUrlOf: (r) => fullUrlOf.get(r), resolve };
}
