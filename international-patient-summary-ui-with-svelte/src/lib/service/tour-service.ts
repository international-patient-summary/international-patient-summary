// The backendless IPS service used by the public tour (spec §6.8): the
// backend's API, held in memory only. Nothing is stored in the browser or sent
// anywhere, and everything is gone on sign-out or reload.
import { LoadError, MAX_INPUT_BYTES, parseText } from '../fhir/parse.ts';
import { recordDecimals, stringifyWritten } from '../fhir/decimals.ts';
import {
	checkIps,
	isServiceId,
	listingOf,
	REFUSALS,
	ServiceError,
	type IpsService,
	type StoredSummary,
	type SummaryListing
} from './service.ts';

interface Row {
	bundle: Record<string, unknown>;
	/** The stored document's JSON, with its numbers as they were written. */
	rawJson?: string;
	created: number;
}

// The backend's PostgreSQL projection cannot store NUL in a key or value.
function containsNul(value: unknown): boolean {
	if (typeof value === 'string') return value.includes('\0');
	if (!value || typeof value !== 'object') return false;
	return Object.entries(value).some(([key, child]) => key.includes('\0') || containsNul(child));
}

export class TourService implements IpsService {
	#rows = new Map<string, Row>();
	#clock = 0;

	constructor(private readonly newId: () => string = () => crypto.randomUUID()) {}

	async create(bundle: unknown, rawJson?: string): Promise<StoredSummary> {
		// The HTTP service receives the written JSON in preference to the object.
		let parsed: unknown;
		try {
			const source = parseText(rawJson ?? JSON.stringify(bundle), { filename: 'bundle.json' });
			parsed = source.data;
			if (rawJson !== undefined) rawJson = source.rawJson;
		} catch (error) {
			if (error instanceof LoadError && error.key === 'tooLarge')
				throw new ServiceError(413, 'too_large');
			throw new ServiceError(400, 'invalid_json');
		}
		if (containsNul(parsed)) throw new ServiceError(400, 'invalid_json');
		const refusal = checkIps(parsed);
		if (refusal) {
			const pointer = REFUSALS.find(([code]) => code === refusal)?.[1];
			throw new ServiceError(422, refusal, pointer);
		}
		const id = this.newId().toLowerCase();
		// Parsing already detached the stored value from the caller.
		const stored = { ...(parsed as Record<string, unknown>), id };
		let text: string | undefined;
		if (rawJson) {
			recordDecimals(stored, rawJson);
			text = stringifyWritten(stored);
		}
		if (new TextEncoder().encode(text ?? JSON.stringify(stored)).length > MAX_INPUT_BYTES)
			throw new ServiceError(413, 'payload_too_large');
		this.#rows.set(id, { bundle: stored, rawJson: text, created: this.#clock++ });
		return { id, bundle: structuredClone(stored), rawJson: text };
	}

	async read(id: string): Promise<StoredSummary> {
		const canonical = id.toLowerCase();
		const row = isServiceId(id) ? this.#rows.get(canonical) : undefined;
		if (!row) throw new ServiceError(404, 'not_found');
		return { id: canonical, bundle: structuredClone(row.bundle), rawJson: row.rawJson };
	}

	async remove(id: string): Promise<void> {
		if (!isServiceId(id) || !this.#rows.delete(id.toLowerCase()))
			throw new ServiceError(404, 'not_found');
	}

	async list(): Promise<SummaryListing[]> {
		return [...this.#rows.entries()]
			.sort(([, a], [, b]) => b.created - a.created)
			.map(([id, { bundle }]) => listingOf(id, bundle));
	}
}
