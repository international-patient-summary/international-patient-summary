// Editing the patient details of an open document (spec §6.11). The loaded
// document is never changed: an edit answers a new one, with every other value
// and every number's written digits as they were.
import type { ContactPoint, FhirResource, HumanName, Patient } from 'fhir/r4';
import {
	list,
	openCopy,
	reissue,
	renameReferences,
	setPrimitive,
	words,
	type Edited,
	type Patch
} from './edit.ts';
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
export type PatientPatch = Patch;

function contactPart(contact: ContactPoint): PatientFieldPart {
	return contact.system === 'phone' || contact.system === 'email' ? contact.system : 'otherContact';
}

const nameWords = (text: string): string[] =>
	text
		.toLocaleLowerCase()
		.split(/[\s,.]+/)
		.filter(Boolean);

/** True when the whole name as text says something its parts do not, such as a second given name. */
function textSaysMore(name: HumanName): boolean {
	const parts = new Set(
		[...list(name.prefix), ...list(name.given), name.family, ...list(name.suffix)].flatMap((part) =>
			nameWords(words(part))
		)
	);
	return nameWords(words(name.text)).some((word) => !parts.has(word));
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
		name && ((!given && !family) || textSaysMore(name))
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

function setName(patient: Patient, patch: PatientPatch): void {
	let name = chosenName(patient.name);
	if (!name) {
		name = {};
		patient.name = [...list(patient.name), name];
	}
	if (patch.name !== undefined) {
		// The parts the old text said are in the new one; a part it did not say stays.
		const said = new Set(nameWords(words(name.text)));
		const isSaid = (part: string) => nameWords(words(part)).every((word) => said.has(word));
		if (list(name.given).every(isSaid)) setPrimitive(name, 'given', []);
		if (isSaid(words(name.family))) setPrimitive(name, 'family', '');
		return setPrimitive(name, 'text', patch.name);
	}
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

/** A copy of the document with `patch` applied to its patient. */
export function editPatient(
	data: unknown,
	rawJson: string | undefined,
	patch: PatientPatch
): Edited {
	const { bundle, patient, composition, resolve } = openCopy(data, rawJson) as ReturnType<
		typeof openCopy
	> & { patient: Patient };

	const renamed = ['given', 'family', 'name'].some((key) => patch[key] !== undefined);
	if (renamed) setName(patient, patch);
	if (patch.birthDate !== undefined) setPrimitive(patient, 'birthDate', patch.birthDate);
	if (patch.gender !== undefined) setPrimitive(patient, 'gender', patch.gender);
	setContacts(patient, patch);

	const name = formatHumanName(patient.name);
	if (renamed && name) {
		if (composition.subject?.display) composition.subject.display = name;
		renameReferences(bundle, (reference) => resolve(reference) === (patient as FhirResource), name);
	}
	return reissue(bundle, patient);
}
