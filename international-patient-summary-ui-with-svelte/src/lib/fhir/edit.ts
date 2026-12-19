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

/** Every Reference that resolves to the edited resource and names it gets the new name. */
export function renameReferences(
	value: unknown,
	isEdited: (reference: string) => boolean,
	name: string
): void {
	if (typeof value !== 'object' || value === null) return;
	const holder = value as Record<string, unknown>;
	// A `#id` means something only inside its own resource.
	if (
		typeof holder.reference === 'string' &&
		typeof holder.display === 'string' &&
		!holder.reference.startsWith('#') &&
		isEdited(holder.reference)
	)
		setPrimitive(holder, 'display', name);
	for (const child of Object.values(holder)) renameReferences(child, isEdited, name);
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
