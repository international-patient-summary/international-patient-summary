// What every edit of an open document shares (spec §6.11, §6.12): it works on
// a copy with the written digits kept, and the copy stops claiming to be the
// document its authors issued.
import type { Bundle, FhirResource } from 'fhir/r4';
import { buildDocument } from './composition.ts';
import { recordDecimals, stringifyWritten } from './decimals.ts';
import type { IpsDocument } from './types.ts';

/** New values by field key; `''` clears the field. */
export type Patch = Partial<Record<string, string>>;

export interface Edited {
	data: unknown;
	rawJson: string;
}

export const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
export const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/** Set or clear a FHIR primitive, with the `_key` extensions that described its old value. */
export function setPrimitive(holder: object, key: string, value: string | string[]): void {
	const target = holder as Record<string, unknown>;
	delete target[`_${key}`];
	if (value.length > 0) target[key] = value;
	else delete target[key];
}

/** Resolve each reference under the entry that owns it, including contained targets. */
export function* referencesTo(
	doc: IpsDocument,
	target: FhirResource
): Generator<Record<string, unknown>> {
	for (const entry of list(doc.bundle.entry)) {
		const owner = entry?.resource as FhirResource | undefined;
		if (!owner) continue;
		const pending: unknown[] = [owner];
		while (pending.length) {
			const value = pending.pop();
			if (!value || typeof value !== 'object') continue;
			const holder = value as Record<string, unknown>;
			if (
				typeof holder.reference === 'string' &&
				doc.resolve(holder.reference, entry.fullUrl, owner) === target
			)
				yield holder;
			for (const child of Object.values(holder)) pending.push(child);
		}
	}
}

export function renameReferences(doc: IpsDocument, target: FhirResource, name: string): void {
	for (const holder of referencesTo(doc, target)) {
		if (typeof holder.display === 'string') setPrimitive(holder, 'display', name);
	}
}

/** A copy of the document to edit; the loaded one is never changed. */
export function openCopy(data: unknown, rawJson: string | undefined): IpsDocument {
	const raw = rawJson ?? JSON.stringify(data);
	const bundle = JSON.parse(raw) as Bundle;
	recordDecimals(bundle, raw);
	return buildDocument(bundle);
}

/**
 * The edited copy as a document of its own: a new identifier and time where it
 * had them, no signature, and no generated narrative repeating the old details
 * on the resource that changed.
 */
export function reissue(bundle: Bundle, changed: FhirResource): Edited {
	delete (changed as { text?: unknown }).text;
	if (bundle.identifier)
		bundle.identifier = {
			system: 'urn:ietf:rfc:3986',
			value: `urn:uuid:${crypto.randomUUID()}`
		};
	if (bundle.timestamp) bundle.timestamp = new Date().toISOString();
	delete bundle.signature;
	return { data: bundle, rawJson: stringifyWritten(bundle) };
}
