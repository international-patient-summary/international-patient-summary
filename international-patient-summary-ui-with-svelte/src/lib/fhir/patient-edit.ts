// Editing the patient details of an open document (spec §6.11). The loaded
// document is never changed: an edit answers a new one, with every other value
// and every number's written digits as they were.
import type { Bundle, ContactPoint, FhirResource, Patient } from 'fhir/r4';
import { buildDocument } from './composition.ts';
import { recordDecimals, stringifyWritten } from './decimals.ts';
import { chosenName, formatHumanName } from './format.ts';

/** What a field is, which names its label. */
export type PatientFieldPart =
	'given' | 'family' | 'name' | 'birthDate' | 'gender' | 'phone' | 'email' | 'otherContact';

export interface PatientField {
	/** The part itself, or `telecom.<index>` for a contact the document has. */
	key: string;
	part: PatientFieldPart;
	value: string;
	/** 1, 2, … when the patient has several of this part. */
	number?: number;
}

/** New values by field key; `''` clears the field. */
export type PatientPatch = Partial<Record<string, string>>;

const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

function contactPart(contact: ContactPoint): PatientFieldPart {
	return contact.system === 'phone' || contact.system === 'email' ? contact.system : 'otherContact';
}

/**
 * The patient's editable details: the name the viewer shows, birth date, gender
 * and the patient's own contacts, with an empty phone or email when there is none.
 */
export function patientFields(patient: Patient): PatientField[] {
	const name = chosenName(patient.name);
	const given = list(name?.given).map(words).filter(Boolean).join(' ');
	const family = words(name?.family);
	const fields: PatientField[] =
		name && !given && !family
			? [{ key: 'name', part: 'name', value: words(name.text) }]
			: [
					{ key: 'given', part: 'given', value: given },
					{ key: 'family', part: 'family', value: family }
				];
	fields.push(
		{ key: 'birthDate', part: 'birthDate', value: words(patient.birthDate) },
		{ key: 'gender', part: 'gender', value: words(patient.gender) }
	);
	const contacts = list(patient.telecom).flatMap((contact, index): PatientField[] => {
		const value = words(contact?.value);
		return value ? [{ key: `telecom.${index}`, part: contactPart(contact), value }] : [];
	});
	for (const part of ['phone', 'email', 'otherContact'] as const) {
		const same = contacts.filter((c) => c.part === part);
		if (same.length > 1) same.forEach((c, i) => (c.number = i + 1));
		if (same.length === 0 && part !== 'otherContact') contacts.push({ key: part, part, value: '' });
	}
	return [...fields, ...contacts];
}

/** Set or clear a FHIR primitive, with the `_key` extensions that described its old value. */
function setPrimitive(holder: object, key: string, value: string | string[]): void {
	const target = holder as Record<string, unknown>;
	delete target[`_${key}`];
	if (value.length > 0) target[key] = value;
	else delete target[key];
}

function setName(patient: Patient, patch: PatientPatch): void {
	let name = chosenName(patient.name);
	if (!name) {
		name = {};
		patient.name = [...list(patient.name), name];
	}
	if (patch.name !== undefined) return setPrimitive(name, 'text', patch.name);
	if (patch.given !== undefined) {
		// One given name written with a space ("Mary Ann") stays one.
		const before = list(name.given);
		const one = before.length === 1 && /\s/.test(words(before[0]));
		setPrimitive(
			name,
			'given',
			one && patch.given ? [patch.given] : patch.given.split(/\s+/).filter(Boolean)
		);
	}
	if (patch.family !== undefined) setPrimitive(name, 'family', patch.family);
	// The whole name as text would still say the old one.
	setPrimitive(name, 'text', '');
}

function setContacts(patient: Patient, patch: PatientPatch): void {
	const contacts = list(patient.telecom).filter((contact, index) => {
		const value = patch[`telecom.${index}`];
		if (value) setPrimitive(contact, 'value', value);
		return value !== '';
	});
	for (const system of ['phone', 'email'] as const) {
		const value = patch[system];
		if (value) contacts.push({ system, value });
	}
	if (contacts.length > 0) patient.telecom = contacts;
	else delete patient.telecom;
}

/** Every Reference that resolves to the patient and names them gets the new name. */
function renameReferences(
	value: unknown,
	isPatient: (reference: string) => boolean,
	name: string
): void {
	if (typeof value !== 'object' || value === null) return;
	const holder = value as Record<string, unknown>;
	// A `#id` means something only inside its own resource.
	if (
		typeof holder.reference === 'string' &&
		typeof holder.display === 'string' &&
		!holder.reference.startsWith('#') &&
		isPatient(holder.reference)
	)
		setPrimitive(holder, 'display', name);
	for (const child of Object.values(holder)) renameReferences(child, isPatient, name);
}

/**
 * A copy of the document with `patch` applied to its patient. It is no longer
 * the document its authors issued, so what would claim that goes too: the
 * Bundle's identifier is new, and its signature and the patient's own generated
 * narrative, which repeats the old details, are removed.
 */
export function editPatient(
	data: unknown,
	rawJson: string | undefined,
	patch: PatientPatch
): { data: unknown; rawJson: string } {
	const raw = rawJson ?? JSON.stringify(data);
	const bundle = JSON.parse(raw) as Bundle;
	recordDecimals(bundle, raw);
	const { patient, composition, resolve } = buildDocument(bundle) as ReturnType<
		typeof buildDocument
	> & { patient: Patient };

	const renamed = ['given', 'family', 'name'].some((key) => patch[key] !== undefined);
	if (renamed) setName(patient, patch);
	if (patch.birthDate !== undefined) setPrimitive(patient, 'birthDate', patch.birthDate);
	if (patch.gender !== undefined) setPrimitive(patient, 'gender', patch.gender);
	setContacts(patient, patch);
	delete patient.text;

	const name = formatHumanName(patient.name);
	if (renamed && name) {
		if (composition.subject?.display) composition.subject.display = name;
		renameReferences(bundle, (reference) => resolve(reference) === (patient as FhirResource), name);
	}

	if (bundle.identifier)
		bundle.identifier = {
			system: 'urn:ietf:rfc:3986',
			value: `urn:uuid:${crypto.randomUUID()}`
		};
	if (bundle.timestamp) bundle.timestamp = new Date().toISOString();
	delete bundle.signature;
	return { data: bundle, rawJson: stringifyWritten(bundle) };
}
