// Editing one allergy, problem or medication statement of an open document
// (spec §6.12). Like the patient's details, an edit answers a new document. An
// edited entry is the person's word, so it says so (a standard security label),
// drops the code and the clinician's assertion that no longer match it, and
// leaves a note of the change in the section's own text.
import type {
	AllergyIntolerance,
	CodeableConcept,
	CompositionSection,
	Condition,
	Dosage,
	FhirResource,
	MedicationStatement
} from 'fhir/r4';
import {
	list,
	openCopy,
	reissue,
	renameReferences,
	referencesTo,
	setPrimitive,
	words,
	type Edited,
	type Patch
} from './edit.ts';
import {
	ALLERGY_CLINICAL_SYSTEM,
	ALLERGY_VERIFICATION_SYSTEM,
	CONDITION_CLINICAL_SYSTEM,
	CONDITION_VERIFICATION_SYSTEM,
	allergySubstance,
	displayOf,
	medicationSource,
	nonblank,
	PATIENT_ASSERTED,
	patientAsserted,
	statusCodeOf,
	summariseDosage
} from './format.ts';
import type { FormatContext, IpsDocument } from './types.ts';

export type EntryPart =
	| 'name'
	| 'reaction'
	| 'severity'
	| 'criticality'
	| 'clinicalStatus'
	| 'verificationStatus'
	| 'onset'
	| 'abatement'
	| 'status'
	| 'dosage'
	| 'effective'
	| 'start'
	| 'end';

export interface EntryField {
	key: EntryPart;
	value: string;
	/** The codes to choose from; a field without them is text or a date. */
	options?: string[];
}

export type EntryPatch = Patch;
export type EditableEntry = AllergyIntolerance | Condition | MedicationStatement;

export const ENTERED_IN_ERROR = 'entered-in-error';
/** The clinical statuses a condition with a date resolved cannot have (FHIR con-4). */
export const ACTIVE_CONDITION = ['active', 'recurrence', 'relapse'];

const ABSENT_URL = 'http://hl7.org/fhir/StructureDefinition/data-absent-reason';

/** `onsetDateTime` can be edited as a date; an age, a range or words cannot. */
function datePart(resource: object, part: 'onset' | 'abatement'): EntryField[] {
	const other = Object.keys(resource).some(
		(key) => key.replace(/^_/, '').startsWith(part) && !key.endsWith('DateTime')
	);
	const value = (resource as Record<string, unknown>)[`${part}DateTime`];
	return other ? [] : [{ key: part, value: words(value) }];
}

// A free-text replacement cannot preserve a coding, an extension, or a
// second label hidden by displayOf's precedence rules.
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

function textOnly(concept?: CodeableConcept): boolean {
	if (concept === undefined) return true;
	return (
		subset(concept, ['text']) && (concept.text === undefined || typeof concept.text === 'string')
	);
}

function canEditReaction(r: AllergyIntolerance): boolean {
	if (r.reaction === undefined) return true;
	if (!Array.isArray(r.reaction)) return false;
	if (r.reaction.length === 0) return true;
	const [first] = r.reaction;
	// Clearing a reaction must not erase the only recorded substance.
	if (!displayOf(r.code) && allergySubstance(r)) return false;
	return (
		r.reaction.length === 1 &&
		isPlainObject(first) &&
		subset(first, ['manifestation', 'severity', 'substance']) &&
		(first.severity === undefined ||
			(typeof first.severity === 'string' &&
				['mild', 'moderate', 'severe'].includes(first.severity))) &&
		Array.isArray(first.manifestation) &&
		first.manifestation.every((m) => isPlainObject(m) && textOnly(m))
	);
}

function allergyFields(r: AllergyIntolerance): EntryField[] {
	const reactions = list(r.reaction);
	const [reaction] = reactions;
	return [
		{ key: 'name', value: allergySubstance(r) ?? '' },
		// Several reactions each keep their own severity, which one field cannot say. Nor can
		// it say a description, which the viewer does not show.
		...(!canEditReaction(r)
			? []
			: ([
					{
						key: 'reaction',
						value: list(reaction?.manifestation)
							.map((m) => displayOf(m))
							.filter(Boolean)
							.join(', ')
					},
					{
						key: 'severity',
						value: words(reaction?.severity),
						options: ['', 'mild', 'moderate', 'severe']
					}
				] satisfies EntryField[])),
		{
			key: 'criticality',
			value: words(r.criticality),
			options: ['', 'low', 'high', 'unable-to-assess']
		},
		{
			key: 'clinicalStatus',
			value: statusCodeOf(r.clinicalStatus, ALLERGY_CLINICAL_SYSTEM) ?? '',
			options: ['active', 'inactive', 'resolved']
		},
		{
			key: 'verificationStatus',
			value: statusCodeOf(r.verificationStatus, ALLERGY_VERIFICATION_SYSTEM) ?? '',
			options: ['unconfirmed', 'presumed', 'confirmed', 'refuted', ENTERED_IN_ERROR]
		},
		...datePart(r, 'onset')
	];
}

function problemFields(r: Condition): EntryField[] {
	const abatement = datePart(r, 'abatement');
	return [
		{ key: 'name', value: displayOf(r.code) ?? '' },
		{
			key: 'clinicalStatus',
			value: statusCodeOf(r.clinicalStatus, CONDITION_CLINICAL_SYSTEM) ?? '',
			options: [...(abatement.length ? ACTIVE_CONDITION : []), 'inactive', 'remission', 'resolved']
		},
		{
			key: 'verificationStatus',
			value: statusCodeOf(r.verificationStatus, CONDITION_VERIFICATION_SYSTEM) ?? '',
			options: [
				'unconfirmed',
				'provisional',
				'differential',
				'confirmed',
				'refuted',
				ENTERED_IN_ERROR
			]
		},
		...datePart(r, 'onset'),
		...abatement
	];
}

const SHOWN_DOSAGE = ['text', 'patientInstruction', 'timing', 'route'];
const SHOWN_REPEAT = ['frequency', 'period', 'periodUnit'];
const subset = (value: unknown, keys: string[]) =>
	value === undefined ||
	(isPlainObject(value) && Object.keys(value).every((key) => keys.includes(key)));

/**
 * True when the viewer's words say all of the dosage, so that replacing them
 * loses nothing unseen (a maximum dose, a site, a second step).
 */
function dosageIsAllShown(dosage: Dosage[] | undefined): boolean {
	if (dosage === undefined) return true;
	if (!Array.isArray(dosage)) return false;
	if (dosage.length === 0) return true;
	// An empty route or timing code, say, is one the words leave out.
	if (summariseDosage(dosage, 'en', (key) => key).partial) return false;
	const [first] = dosage;
	// Checked without narrowing: `first` keeps its `Dosage` type below.
	if (!isPlainObject(first as unknown)) return false;
	if (first.doseAndRate !== undefined) {
		if (!Array.isArray(first.doseAndRate) || first.doseAndRate.length > 1) return false;
		if (!first.doseAndRate.every((d) => isPlainObject(d as unknown))) return false;
	}
	const repeat = first.timing?.repeat;
	const dose = first.doseAndRate?.[0];
	const range = dose?.doseRange;
	const quantities = [dose?.doseQuantity, range?.low, range?.high];
	// The single text field uses text OR dose, and frequency OR event timing.
	// Never replace structured details missing from that field.
	return (
		dosage.length === 1 &&
		subset(first, [...SHOWN_DOSAGE, 'asNeededBoolean', 'asNeededCodeableConcept', 'doseAndRate']) &&
		textOnly(first.route) &&
		textOnly(first.timing?.code) &&
		textOnly(first.asNeededCodeableConcept) &&
		!(first.asNeededBoolean && first.asNeededCodeableConcept) &&
		subset(range, ['low', 'high']) &&
		quantities.every(
			(q) =>
				q === undefined ||
				(isPlainObject(q) &&
					typeof q.value === 'number' &&
					Number.isFinite(q.value) &&
					(q.unit === undefined || typeof q.unit === 'string') &&
					subset(q, ['value', 'unit']))
		) &&
		!(first.text && first.patientInstruction) &&
		// The words are the text alone, so nothing structured beside it would be seen.
		!(
			first.text &&
			[first.route, first.timing, first.asNeededBoolean, first.asNeededCodeableConcept].some(
				(part) => part !== undefined
			)
		) &&
		subset(first.timing, ['code', 'repeat']) &&
		!(first.timing?.code && first.timing.repeat) &&
		(repeat === undefined ||
			(isPlainObject(repeat) &&
				(repeat.when !== undefined
					? Array.isArray(repeat.when) &&
						repeat.when.every((event) => nonblank(event)) &&
						subset(repeat, ['when'])
					: typeof repeat.frequency === 'number' &&
						typeof repeat.period === 'number' &&
						!!nonblank(repeat.periodUnit) &&
						!!(repeat.frequency && repeat.period) &&
						subset(repeat, SHOWN_REPEAT)))) &&
		!(dose && (first.text || first.patientInstruction)) &&
		!(dose?.doseQuantity && dose.doseRange) &&
		(first.asNeededBoolean === undefined || first.asNeededBoolean === true) &&
		[first.text, first.patientInstruction].every((s) => s === undefined || typeof s === 'string') &&
		subset(dose, ['doseQuantity', 'doseRange'])
	);
}

function medicationFields(
	r: MedicationStatement,
	doc: IpsDocument,
	{ locale, t }: FormatContext
): EntryField[] {
	const target = doc.resolve(r.medicationReference?.reference, undefined, r);
	const { concept } = medicationSource(r.medicationCodeableConcept, target);
	const dosage = summariseDosage(r.dosage, locale, t);
	return [
		{ key: 'name', value: displayOf(concept) ?? nonblank(r.medicationReference?.display) ?? '' },
		...(dosageIsAllShown(r.dosage)
			? ([
					{
						key: 'dosage',
						value: [dosage.text ?? dosage.dose, dosage.route, dosage.frequency]
							.filter(Boolean)
							.join(', ')
					}
				] satisfies EntryField[])
			: []),
		{
			key: 'status',
			value: words(r.status),
			options: [
				'active',
				'completed',
				'intended',
				'stopped',
				'on-hold',
				'not-taken',
				'unknown',
				ENTERED_IN_ERROR
			]
		},
		...((r.effectiveDateTime
			? [{ key: 'effective', value: words(r.effectiveDateTime) }]
			: [
					{ key: 'start', value: words(r.effectivePeriod?.start) },
					{ key: 'end', value: words(r.effectivePeriod?.end) }
				]) satisfies EntryField[])
	];
}

const positionOf = (doc: IpsDocument, resource: FhirResource): number =>
	list(doc.bundle.entry).findIndex((e) => e?.resource === resource);

/**
 * What can be edited of an entry, or undefined for one that cannot be: another
 * kind (a prescription is its prescriber's order), one with no entry of its own
 * in the Bundle, or one whose meaning an extension changes.
 */
export function entryFields(
	resource: FhirResource,
	doc: IpsDocument,
	ctx: FormatContext
): EntryField[] | undefined {
	if ('modifierExtension' in resource || positionOf(doc, resource) < 0) return undefined;
	if (resource.resourceType === 'AllergyIntolerance') return allergyFields(resource);
	if (resource.resourceType === 'Condition') return problemFields(resource);
	if (resource.resourceType === 'MedicationStatement') return medicationFields(resource, doc, ctx);
	return undefined;
}

const status = (system: string, code: string): CodeableConcept => ({ coding: [{ system, code }] });

function setStatuses(
	r: AllergyIntolerance | Condition,
	patch: EntryPatch,
	clinical: string,
	verification: string
): void {
	if (patch.clinicalStatus) r.clinicalStatus = status(clinical, patch.clinicalStatus);
	if (patch.verificationStatus)
		r.verificationStatus = status(verification, patch.verificationStatus);
	// FHIR allows an entry made in error no clinical status (ait-2, con-5).
	if (statusCodeOf(r.verificationStatus, verification) === ENTERED_IN_ERROR)
		delete r.clinicalStatus;
}

function setDates(r: AllergyIntolerance | Condition, patch: EntryPatch): void {
	for (const part of ['onset', 'abatement'] as const) {
		const value = patch[part];
		if (value !== undefined) setPrimitive(r, `${part}DateTime`, value);
	}
	// Who asserted the entry did not assert this.
	delete r.asserter;
}

function setAllergy(r: AllergyIntolerance, patch: EntryPatch): void {
	const editableReaction = canEditReaction(r);
	if (patch.name) {
		r.code = { text: patch.name };
		for (const reaction of list(r.reaction)) delete reaction.substance;
	}
	if (editableReaction && (patch.reaction !== undefined || patch.severity !== undefined)) {
		const reaction = list(r.reaction)[0] ?? { manifestation: [] };
		if (patch.reaction !== undefined) {
			reaction.manifestation = patch.reaction ? [{ text: patch.reaction }] : [];
		}
		if (patch.severity !== undefined) setPrimitive(reaction, 'severity', patch.severity);
		if (list(reaction.manifestation).length > 0) r.reaction = [reaction];
		// The substance is recorded nowhere else, and was not shown: it stays.
		else if (reaction.substance)
			r.reaction = [
				{
					...reaction,
					manifestation: [{ extension: [{ url: ABSENT_URL, valueCode: 'unknown' }] }]
				}
			];
		else delete r.reaction;
	}
	if (patch.criticality !== undefined) setPrimitive(r, 'criticality', patch.criticality);
	setStatuses(r, patch, ALLERGY_CLINICAL_SYSTEM, ALLERGY_VERIFICATION_SYSTEM);
	setDates(r, patch);
}

function setProblem(r: Condition, patch: EntryPatch): void {
	if (
		patch.clinicalStatus &&
		ACTIVE_CONDITION.includes(patch.clinicalStatus) &&
		!datePart(r, 'abatement').length
	)
		throw new Error('Active condition conflicts with a non-date abatement');
	if (patch.name) r.code = { text: patch.name };
	setStatuses(r, patch, CONDITION_CLINICAL_SYSTEM, CONDITION_VERIFICATION_SYSTEM);
	setDates(r, patch);
}

/** True when anything in the document still points at `target`. */
function isReferenced(doc: IpsDocument, target: FhirResource): boolean {
	return !referencesTo(doc, target).next().done;
}

function setMedication(r: MedicationStatement, patch: EntryPatch, doc: IpsDocument): void {
	if (patch.name) {
		// The Medication holds the old medicine's code, strength and form.
		const old = doc.resolve(r.medicationReference?.reference, undefined, r);
		delete r.medicationReference;
		r.medicationCodeableConcept = { text: patch.name };
		if (old?.resourceType === 'Medication' && !isReferenced(doc, old)) {
			doc.bundle.entry = doc.bundle.entry!.filter((e) => e?.resource !== old);
			if (r.contained) r.contained = r.contained.filter((c) => c !== old);
			if (r.contained?.length === 0) delete r.contained;
		}
	}
	if (patch.status) {
		setPrimitive(r, 'status', patch.status);
		delete r.statusReason;
	}
	if (patch.dosage !== undefined && dosageIsAllShown(r.dosage)) {
		if (patch.dosage) r.dosage = [{ text: patch.dosage }];
		else delete r.dosage;
	}
	if (patch.effective !== undefined) setPrimitive(r, 'effectiveDateTime', patch.effective);
	if (patch.start !== undefined || patch.end !== undefined) {
		const period = r.effectivePeriod ?? {};
		// An extension here says why the dates were missing.
		delete period.extension;
		for (const key of ['start', 'end'] as const) {
			const value = patch[key];
			if (value !== undefined) setPrimitive(period, key, value);
		}
		setPrimitive(r, 'effectiveDateTime', '');
		delete (r as { _effectivePeriod?: unknown })._effectivePeriod;
		if (period.start || period.end) r.effectivePeriod = period;
		else delete r.effectivePeriod;
	}
	// The IPS wants when, or why it is not known.
	if (!r.effectiveDateTime && !r.effectivePeriod && !r._effectiveDateTime)
		r._effectiveDateTime = { extension: [{ url: ABSENT_URL, valueCode: 'unknown' }] };
	delete r.informationSource;
}

const escapeXml = (text: string): string =>
	text
		.replace(/\p{Cc}/gu, ' ')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');

/** Put the note first in the section's text, whose own words stay as written. */
function addNote(section: CompositionSection, note: string, locale: string): void {
	const added = `<p lang="${locale}" xml:lang="${locale}"><strong>${escapeXml(note)}</strong></p>`;
	// Whatever the text starts with (a declaration, a prefixed or missing <div>), it is kept.
	const div = words(section.text?.div).replace(/^<\?xml[^>]*\?>\s*/, '');
	const start = /^<div\b(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(div)?.[0];
	section.text = {
		...section.text,
		status: 'additional',
		div:
			start && !start.endsWith('/>')
				? `${start}${added}${div.slice(start.length)}`
				: `<div xmlns="http://www.w3.org/1999/xhtml">${added}${/^<div\b[^>]*\/>$/.test(div) ? '' : div}</div>`
	};
}

/**
 * A copy of the document with `patch` applied to one of its entries.
 * `note` says what changed, in words, for the sections that list the entry.
 */
export function editEntry(
	source: IpsDocument,
	rawJson: string | undefined,
	resource: EditableEntry,
	patch: EntryPatch,
	note: { text: string; locale: string }
): Edited {
	const doc = openCopy(source.bundle, rawJson);
	const { bundle } = doc;
	const r = bundle.entry![positionOf(source, resource)].resource as EditableEntry;

	if (r.resourceType === 'AllergyIntolerance') setAllergy(r, patch);
	else if (r.resourceType === 'Condition') setProblem(r, patch);
	else setMedication(r, patch, doc);
	if (patch.name) renameReferences(doc, r, patch.name);
	if (!patientAsserted(r))
		r.meta = { ...r.meta, security: [...list(r.meta?.security), { ...PATIENT_ASSERTED }] };
	for (const { section, entries } of doc.sections)
		if (section && entries.some((e) => e.resource === r)) addNote(section, note.text, note.locale);
	return reissue(bundle, r);
}
