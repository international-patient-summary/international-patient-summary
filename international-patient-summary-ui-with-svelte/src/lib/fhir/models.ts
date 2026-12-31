// View models: one per kind of entry, holding exactly what the Lily medical
// components take (codes for data-* attributes, words for every status), plus
// ordered `fields` for the Markdown and PDF exports. Every UI word comes
// from `t`; clinical content is as supplied. Pure TypeScript, no Svelte.
import { formatWritten, writtenNumber } from './decimals.ts';
import type {
	AllergyIntolerance,
	CarePlan,
	ClinicalImpression,
	CodeableConcept,
	Condition,
	Consent,
	DeviceUseStatement,
	DiagnosticReport,
	DocumentReference,
	Extension,
	FamilyMemberHistory,
	FhirResource,
	Flag,
	Immunization,
	ImmunizationRecommendation,
	MedicationRequest,
	MedicationStatement,
	Observation,
	ObservationComponent,
	Procedure,
	Reference
} from 'fhir/r4';
import { DATA_ABSENT_REASON_SYSTEM, emptyReasonCoding } from './absent.ts';
import {
	ALLERGY_CLINICAL_SYSTEM,
	ALLERGY_VERIFICATION_SYSTEM,
	CONDITION_CLINICAL_SYSTEM,
	CONDITION_VERIFICATION_SYSTEM,
	allergySubstance,
	codeOf,
	codesOf,
	displayOf,
	medicationSource,
	nonblank,
	displayOfAny,
	formatFhirDate,
	formatHumanName,
	formatPeriod,
	formatQuantityNumber,
	formatQuantityValue,
	formatRange,
	formatRatio,
	formatResultDate,
	hasMalformedCoding,
	isoDatePart,
	patientAsserted,
	statusCodeOf,
	summariseDosage,
	type CodeLabel
} from './format.ts';
import type { FormatContext, IpsDocument, IpsSection, ResolvedEntry, Translate } from './types.ts';

/** A label and value pair, for export tables. `label` is already in words. */
export interface Field {
	key: string;
	label: string;
	value: string;
}

interface BaseModel {
	/** Stable key for {#each}: the entry's fullUrl or reference. */
	id: string;
	resourceType: string;
	/** The main words: substance, medicine, condition, test… */
	title: string;
	codes: CodeLabel[];
	fields: Field[];
	resource: FhirResource;
	/** True for an entered-in-error record, which must never read as a plain one. */
	enteredInError: boolean;
	/** "Stated by the patient", when the entry's security label says so. */
	sourceLabel?: string;
	/** "Do not give" or "Do not do", when the resource says `doNotPerform`. */
	notToBeDone?: string;
	/** Said when part of the entry could not be read. */
	notice?: string;
	/** The list item parts written in the document's words, not the interface's (AU35). */
	documentWords?: string[];
}

export interface AllergyModel extends BaseModel {
	kind: 'allergy';
	reaction?: string;
	/** Substances the reactions name other than the entry's own, each with what it caused. */
	reactionSubstance?: string;
	severity?: 'mild' | 'moderate' | 'severe';
	severityLabel?: string;
	criticality?: 'low' | 'high' | 'unable-to-assess';
	criticalityLabel?: string;
	clinicalStatus?: 'active' | 'inactive' | 'resolved';
	clinicalStatusLabel?: string;
	verificationStatus?: 'unconfirmed' | 'presumed' | 'confirmed' | 'refuted' | 'entered-in-error';
	verificationStatusLabel?: string;
	typeLabel?: string;
	categoryLabel?: string;
	onset?: string;
	onsetLabel?: string;
}

export type MedicationStatus =
	| 'active'
	| 'completed'
	| 'entered-in-error'
	| 'intended'
	| 'stopped'
	| 'on-hold'
	| 'unknown'
	| 'not-taken';

export interface MedicationModel extends BaseModel {
	kind: 'medication';
	strength?: string;
	form?: string;
	route?: string;
	frequency?: string;
	dosageText?: string;
	status?: MedicationStatus;
	statusLabel?: string;
	effective?: string;
	effectiveLabel?: string;
	/** True when the medicine is current (active, intended, on hold or draft, and not refused). */
	current: boolean;
}

export interface ProblemModel extends BaseModel {
	kind: 'problem';
	clinicalStatus?: 'active' | 'recurrence' | 'relapse' | 'inactive' | 'remission' | 'resolved';
	clinicalStatusLabel?: string;
	verificationStatus?:
		'unconfirmed' | 'provisional' | 'differential' | 'confirmed' | 'refuted' | 'entered-in-error';
	verificationStatusLabel?: string;
	severityLabel?: string;
	onset?: string;
	onsetLabel?: string;
	abatement?: string;
	abatementLabel?: string;
	active: boolean;
}

export interface ImmunizationModel extends BaseModel {
	kind: 'immunization';
	occurrence?: string;
	occurrenceLabel?: string;
	doseNumberLabel?: string;
	status?: 'completed' | 'entered-in-error' | 'not-done';
	statusLabel?: string;
	lotNumber?: string;
	performer?: string;
}

export interface ProcedureModel extends BaseModel {
	kind: 'procedure';
	status?:
		| 'preparation'
		| 'in-progress'
		| 'not-done'
		| 'on-hold'
		| 'stopped'
		| 'completed'
		| 'entered-in-error'
		| 'unknown';
	statusLabel?: string;
	performed?: string;
	performedLabel?: string;
}

export interface DeviceModel extends BaseModel {
	kind: 'device';
	status?: 'active' | 'completed' | 'entered-in-error' | 'intended' | 'stopped' | 'on-hold';
	statusLabel?: string;
	timing?: string;
	timingLabel?: string;
}

export type ObservationViewStatus =
	| 'final'
	| 'preliminary'
	| 'amended'
	| 'corrected'
	| 'entered-in-error'
	| 'cancelled'
	| 'masked'
	| 'not-recorded'
	| 'unavailable';

export interface ObservationMeter {
	value: number;
	min: number;
	max: number;
	low?: number;
	high?: number;
}

export interface ObservationModel extends BaseModel {
	kind: 'observation';
	value: string;
	unit?: string;
	interpretation?: string;
	flagLabel?: string;
	range?: string;
	/**
	 * Where a numeric value sits against a numeric reference range, for the
	 * picture beside the words (Lily ObservationView `meter*`, 0.12). Only when
	 * the value and the range are numbers in the same unit.
	 */
	meter?: ObservationMeter;
	status: ObservationViewStatus;
	statusLabel?: string;
	effective?: string;
	effectiveLabel?: string;
	components: ObservationModel[];
	/** The category in words ("Laboratory", "Vital signs"), when supplied. */
	categoryLabel?: string;
}

export interface ReportModel extends BaseModel {
	kind: 'report';
	statusLabel?: string;
	effective?: string;
	effectiveLabel?: string;
	results: ObservationModel[];
	conclusion?: string;
}

export interface AlertModel extends BaseModel {
	kind: 'alert';
	status?: string;
	statusLabel?: string;
	categoryLabel?: string;
	periodLabel?: string;
	active: boolean;
}

export interface GenericModel extends BaseModel {
	kind: 'generic';
	status?: string;
	statusLabel?: string;
	date?: string;
	dateLabel?: string;
	description?: string;
}

export type EntryModel =
	| AllergyModel
	| MedicationModel
	| ProblemModel
	| ImmunizationModel
	| ProcedureModel
	| DeviceModel
	| ObservationModel
	| ReportModel
	| AlertModel
	| GenericModel;

/** t(key), or `fallback` when the key has no message (t returns the key). */
export function wordOr(t: Translate, key: string, fallback: string): string;
export function wordOr(t: Translate, key: string, fallback: string | undefined): string | undefined;
export function wordOr(
	t: Translate,
	key: string,
	fallback: string | undefined
): string | undefined {
	const word = t(key);
	return word === key ? fallback : word;
}

function statusWord(
	t: Translate,
	code: string | undefined,
	concept?: CodeableConcept
): string | undefined {
	if (!code) return displayOf(concept);
	return wordOr(t, `status.${code}`, displayOf(concept) ?? code);
}

/** Whether `statusWord` writes the document's words, having none of its own. */
function quoted(t: Translate, code: string | undefined, concept?: CodeableConcept): boolean {
	return !!displayOf(concept) && (!code || t(`status.${code}`) === `status.${code}`);
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
	return allowed.includes(value as T) ? (value as T) : undefined;
}

function field(t: Translate, key: string, value: string | undefined): Field[] {
	return value ? [{ key, label: t(`fields.${key}`), value }] : [];
}

/** "data-absent-reason" extension on a primitive's shadow element (`_timingDateTime`). */
function absentReasonOf(resource: object, element: string): string | undefined {
	const shadow = (resource as Record<string, { extension?: Extension[] } | undefined>)[
		`_${element}`
	];
	return shadow?.extension?.find(
		(e) => e.url === 'http://hl7.org/fhir/StructureDefinition/data-absent-reason'
	)?.valueCode;
}

function base(
	entry: ResolvedEntry,
	resource: FhirResource,
	title: string | undefined,
	t: Translate,
	concept?: CodeableConcept
) {
	return {
		id: entry.fullUrl ?? entry.reference,
		resourceType: resource.resourceType,
		title: title ?? t('values.notStated'),
		codes: codesOf(concept),
		resource,
		enteredInError: false
	};
}

/** A supplied age or string must never become a calendar date or a PDF sort key. */
function timingText(
	{ locale, t }: FormatContext,
	date: string | undefined,
	period: Condition['onsetPeriod'],
	age: Condition['onsetAge'],
	range: Condition['onsetRange'],
	words: string | undefined
): string | undefined {
	return (
		formatResultDate(date, locale) ??
		formatPeriod(period, locale, t, formatResultDate) ??
		(typeof age?.value === 'number' ? formatQuantityValue(age, locale, true) : undefined) ??
		formatRange(
			{
				low: typeof range?.low?.value === 'number' ? range.low : undefined,
				high: typeof range?.high?.value === 'number' ? range.high : undefined
			},
			locale,
			t,
			true
		) ??
		words
	);
}

const invalidList = (items: unknown) =>
	items != null && (!Array.isArray(items) || items.some((item) => item == null));

function allergyModel(
	entry: ResolvedEntry,
	r: AllergyIntolerance,
	ctx: FormatContext
): AllergyModel {
	const { t } = ctx;
	// One severity for all the reactions is shown as the entry's severity; where
	// they differ, each stays with its own manifestations (never the highest for all).
	const reactions = (Array.isArray(r.reaction) ? r.reaction : []).map((x) => ({
		words: (Array.isArray(x?.manifestation) ? x.manifestation : [])
			.map((m) => displayOf(m))
			.filter((s): s is string => !!s)
			.join(', '),
		severity: pick(x?.severity, ['mild', 'moderate', 'severe'] as const),
		substance: displayOf(x?.substance)
	}));
	const mixed = new Set(reactions.map((x) => x.severity)).size > 1;
	const severity = mixed ? undefined : reactions[0]?.severity;
	const reactionText = reactions
		.map((x) =>
			mixed && x.severity
				? [x.words, `(${t(`severity.${x.severity}`)})`].filter(Boolean).join(' ')
				: x.words
		)
		.filter(Boolean)
		.join(mixed ? '; ' : ', ');
	// An unreadable detail must not displace the substance or criticality.
	const incomplete =
		invalidList(r.reaction) || r.reaction?.some((item) => invalidList(item.manifestation));
	const reactionNotice = incomplete
		? t('values.resourceUnreadable', { type: t('fields.reaction') })
		: undefined;
	const criticality = pick(r.criticality, ['low', 'high', 'unable-to-assess'] as const);
	const clinical = statusCodeOf(r.clinicalStatus, ALLERGY_CLINICAL_SYSTEM);
	const verification = statusCodeOf(r.verificationStatus, ALLERGY_VERIFICATION_SYSTEM);
	const onset = r.onsetDateTime ?? r.onsetPeriod?.start;
	// With no code, the substance the reaction names (the mobile apps' M-VIEW-4).
	const own = base(entry, r, allergySubstance(r), t, r.code);
	const substances = reactions.flatMap((x) => {
		if (!x.substance || x.substance.toLowerCase() === own.title.toLowerCase()) return [];
		const caused = x.words || (mixed && x.severity ? t(`severity.${x.severity}`) : '');
		return [caused ? `${x.substance} (${caused})` : x.substance];
	});
	const m: AllergyModel = {
		...own,
		kind: 'allergy',
		reaction: [reactionText, reactionNotice].filter(Boolean).join('; ') || undefined,
		reactionSubstance: substances.join('; ') || undefined,
		documentWords: [
			...(quoted(t, clinical, r.clinicalStatus) ? ['clinical-status'] : []),
			...(quoted(t, verification, r.verificationStatus) ? ['verification-status'] : [])
		],
		severity,
		severityLabel: severity ? t(`severity.${severity}`) : undefined,
		criticality,
		criticalityLabel: criticality ? t(`criticality.${criticality}`) : undefined,
		clinicalStatus: pick(clinical, ['active', 'inactive', 'resolved'] as const),
		clinicalStatusLabel: statusWord(t, clinical, r.clinicalStatus),
		verificationStatus: pick(verification, [
			'unconfirmed',
			'presumed',
			'confirmed',
			'refuted',
			'entered-in-error'
		] as const),
		verificationStatusLabel: statusWord(t, verification, r.verificationStatus),
		typeLabel: r.type ? wordOr(t, `allergyType.${r.type}`, r.type) : undefined,
		categoryLabel: invalidList(r.category)
			? t('values.resourceUnreadable', { type: t('fields.category') })
			: r.category?.map((c) => wordOr(t, `allergyCategory.${c}`, c)).join(', ') || undefined,
		onset: isoDatePart(onset),
		onsetLabel: timingText(
			ctx,
			r.onsetDateTime,
			r.onsetPeriod,
			r.onsetAge,
			r.onsetRange,
			r.onsetString
		),
		fields: []
	};
	m.enteredInError = verification === 'entered-in-error';
	m.fields = [
		...field(t, 'substance', m.title),
		...field(t, 'reaction', m.reaction),
		...field(t, 'reactionSubstance', m.reactionSubstance),
		...field(t, 'severity', m.severityLabel),
		...field(t, 'criticality', m.criticalityLabel),
		...field(t, 'clinicalStatus', m.clinicalStatusLabel),
		...field(t, 'verificationStatus', m.verificationStatusLabel),
		...field(t, 'type', m.typeLabel),
		...field(t, 'category', m.categoryLabel),
		...field(t, 'onset', m.onsetLabel)
	];
	return m;
}

function medicationModel(
	entry: ResolvedEntry,
	r: MedicationStatement | MedicationRequest,
	doc: IpsDocument,
	ctx: FormatContext
): MedicationModel {
	const { t, locale } = ctx;
	const medication = r.medicationReference
		? doc.resolve(r.medicationReference.reference, entry.fullUrl, r)
		: undefined;
	const { concept, med } = medicationSource(r.medicationCodeableConcept, medication);
	const name = displayOf(concept) ?? nonblank(r.medicationReference?.display);
	const dosage = summariseDosage(
		r.resourceType === 'MedicationStatement' ? r.dosage : r.dosageInstruction,
		locale,
		t
	);
	const ingredientStrength = med?.ingredient
		?.map((i) => formatRatio(i.strength, locale))
		.filter((s): s is string => !!s)
		.join(' + ');
	const rawStatus = r.status;
	const statusMap: Record<string, MedicationStatus> = {
		active: 'active',
		completed: 'completed',
		'entered-in-error': 'entered-in-error',
		intended: 'intended',
		stopped: 'stopped',
		'on-hold': 'on-hold',
		unknown: 'unknown',
		'not-taken': 'not-taken',
		draft: 'intended',
		cancelled: 'stopped'
	};
	const effective =
		r.resourceType === 'MedicationStatement'
			? (r.effectiveDateTime ?? r.effectivePeriod?.start)
			: r.authoredOn;
	const effectiveLabel =
		r.resourceType === 'MedicationStatement'
			? r.effectivePeriod
				? formatPeriod(r.effectivePeriod, locale, t)
				: formatFhirDate(r.effectiveDateTime, locale)
			: r.authoredOn
				? t('format.prescribedOn', { date: formatFhirDate(r.authoredOn, locale) ?? '' })
				: undefined;
	const effectiveAbsent =
		r.resourceType === 'MedicationStatement' && !effectiveLabel
			? absentReasonOf(r, r.effectivePeriod ? 'effectivePeriod' : 'effectiveDateTime')
			: undefined;
	const m: MedicationModel = {
		...base(entry, r, name, t, concept),
		kind: 'medication',
		strength: ingredientStrength || undefined,
		form: displayOf(med?.form),
		route: dosage.route,
		frequency: dosage.frequency,
		dosageText: [dosage.dose, dosage.text].filter(Boolean).join(', ') || undefined,
		status: rawStatus ? statusMap[rawStatus] : undefined,
		statusLabel: statusWord(t, rawStatus),
		effective: isoDatePart(effective),
		effectiveLabel:
			effectiveLabel ??
			(effectiveAbsent ? wordOr(t, `absentReason.${effectiveAbsent}`, effectiveAbsent) : undefined),
		current:
			(r as { doNotPerform?: unknown }).doNotPerform !== true &&
			['active', 'intended', 'on-hold', 'draft'].includes(rawStatus ?? ''),
		fields: []
	};
	m.enteredInError = rawStatus === 'entered-in-error';
	m.fields = [
		...field(t, 'medication', m.title),
		...field(t, 'strength', m.strength),
		...field(t, 'form', m.form),
		...field(
			t,
			'dosage',
			[m.dosageText, m.route, m.frequency].filter(Boolean).join(', ') || undefined
		),
		...field(t, 'status', m.statusLabel),
		...field(t, 'effective', m.effectiveLabel)
	];
	return m;
}

function problemModel(entry: ResolvedEntry, r: Condition, ctx: FormatContext): ProblemModel {
	const { t } = ctx;
	const clinical = statusCodeOf(r.clinicalStatus, CONDITION_CLINICAL_SYSTEM);
	const verification = statusCodeOf(r.verificationStatus, CONDITION_VERIFICATION_SYSTEM);
	const onset = r.onsetDateTime ?? r.onsetPeriod?.start;
	const abatement = r.abatementDateTime ?? r.abatementPeriod?.end ?? r.abatementPeriod?.start;
	const onsetText = timingText(
		ctx,
		r.onsetDateTime,
		r.onsetPeriod,
		r.onsetAge,
		r.onsetRange,
		r.onsetString
	);
	const endText = timingText(
		ctx,
		r.abatementDateTime,
		r.abatementPeriod,
		r.abatementAge,
		r.abatementRange,
		r.abatementString
	);
	const m: ProblemModel = {
		...base(entry, r, displayOf(r.code), t, r.code),
		kind: 'problem',
		clinicalStatus: pick(clinical, [
			'active',
			'recurrence',
			'relapse',
			'inactive',
			'remission',
			'resolved'
		] as const),
		clinicalStatusLabel: statusWord(t, clinical, r.clinicalStatus),
		verificationStatus: pick(verification, [
			'unconfirmed',
			'provisional',
			'differential',
			'confirmed',
			'refuted',
			'entered-in-error'
		] as const),
		verificationStatusLabel: statusWord(t, verification, r.verificationStatus),
		severityLabel: displayOf(r.severity),
		// A condition's severity is the document's concept, not a word of ours.
		documentWords: [
			'severity',
			...(quoted(t, clinical, r.clinicalStatus) ? ['clinical-status'] : []),
			...(quoted(t, verification, r.verificationStatus) ? ['verification-status'] : [])
		],
		onset: isoDatePart(onset),
		onsetLabel:
			onsetText &&
			(r.onsetDateTime
				? t('format.onset', { date: onsetText })
				: t('fields.onset') + ': ' + onsetText),
		abatement: isoDatePart(abatement),
		abatementLabel:
			endText &&
			(r.abatementDateTime
				? t('format.abatement', { date: endText })
				: t('fields.abatement') + ': ' + endText),
		active: clinical ? ['active', 'recurrence', 'relapse'].includes(clinical) : !endText,
		fields: []
	};
	m.enteredInError = verification === 'entered-in-error';
	m.fields = [
		...field(t, 'condition', m.title),
		...field(t, 'clinicalStatus', m.clinicalStatusLabel),
		...field(t, 'verificationStatus', m.verificationStatusLabel),
		...field(t, 'severity', m.severityLabel),
		...field(t, 'onset', onsetText),
		...field(t, 'abatement', endText)
	];
	return m;
}

function immunizationModel(
	entry: ResolvedEntry,
	r: Immunization,
	doc: IpsDocument,
	ctx: FormatContext
): ImmunizationModel {
	const { t, locale } = ctx;
	const dose = r.protocolApplied?.[0];
	const doseNumber = dose?.doseNumberPositiveInt ?? dose?.doseNumberString;
	const series = dose?.seriesDosesPositiveInt ?? dose?.seriesDosesString;
	const doseNumberLabel =
		doseNumber !== undefined
			? series !== undefined
				? t('format.doseOf', { dose: String(doseNumber), series: String(series) })
				: t('format.dose', { dose: String(doseNumber) })
			: undefined;
	const performerRef = r.performer?.[0]?.actor;
	const performerResource = doc.resolve(performerRef?.reference, entry.fullUrl, r);
	const performer =
		performerRef?.display ??
		(performerResource?.resourceType === 'Practitioner' ||
		performerResource?.resourceType === 'Patient' ||
		performerResource?.resourceType === 'RelatedPerson'
			? formatHumanName(performerResource.name)
			: performerResource?.resourceType === 'Organization'
				? performerResource.name
				: performerResource?.resourceType === 'PractitionerRole'
					? (() => {
							const p = doc.resolve(
								performerResource.practitioner?.reference,
								undefined,
								performerResource
							);
							return p?.resourceType === 'Practitioner' ? formatHumanName(p.name) : undefined;
						})()
					: undefined);
	const occurrence = r.occurrenceDateTime;
	const m: ImmunizationModel = {
		...base(entry, r, displayOf(r.vaccineCode), t, r.vaccineCode),
		kind: 'immunization',
		occurrence: isoDatePart(occurrence),
		occurrenceLabel: r.occurrenceString ?? formatFhirDate(occurrence, locale),
		doseNumberLabel,
		status: pick(r.status, ['completed', 'entered-in-error', 'not-done'] as const),
		statusLabel: statusWord(t, r.status),
		lotNumber: r.lotNumber,
		performer,
		fields: []
	};
	m.enteredInError = r.status === 'entered-in-error';
	m.fields = [
		...field(t, 'vaccine', m.title),
		...field(t, 'date', m.occurrenceLabel),
		...field(t, 'dose', m.doseNumberLabel),
		...field(t, 'status', m.statusLabel),
		...field(t, 'lotNumber', m.lotNumber),
		...field(t, 'performer', m.performer)
	];
	return m;
}

function procedureModel(entry: ResolvedEntry, r: Procedure, ctx: FormatContext): ProcedureModel {
	const { t, locale } = ctx;
	const performed = r.performedDateTime ?? r.performedPeriod?.start;
	const m: ProcedureModel = {
		...base(entry, r, displayOf(r.code), t, r.code),
		kind: 'procedure',
		status: pick(r.status, [
			'preparation',
			'in-progress',
			'not-done',
			'on-hold',
			'stopped',
			'completed',
			'entered-in-error',
			'unknown'
		] as const),
		statusLabel: statusWord(t, r.status),
		performed: isoDatePart(performed),
		performedLabel:
			r.performedString ??
			(r.performedPeriod
				? formatPeriod(r.performedPeriod, locale, t)
				: formatFhirDate(performed, locale)) ??
			// An age or a range of ages, when that is how the time was recorded.
			timingText(ctx, undefined, undefined, r.performedAge, r.performedRange, undefined),
		fields: []
	};
	m.enteredInError = r.status === 'entered-in-error';
	m.fields = [
		...field(t, 'procedure', m.title),
		...field(t, 'status', m.statusLabel),
		...field(t, 'performed', m.performedLabel)
	];
	return m;
}

function deviceModel(
	entry: ResolvedEntry,
	r: DeviceUseStatement,
	doc: IpsDocument,
	ctx: FormatContext
): DeviceModel {
	const { t, locale } = ctx;
	const device = doc.resolve(r.device?.reference, entry.fullUrl, r);
	const concept = device?.resourceType === 'Device' ? device.type : undefined;
	const deviceName =
		(device?.resourceType === 'Device'
			? (device.deviceName?.[0]?.name ?? displayOf(device.type))
			: undefined) ?? r.device?.display;
	const timing = r.timingDateTime ?? r.timingPeriod?.start;
	const timingAbsent = timing ? undefined : absentReasonOf(r, 'timingDateTime');
	const m: DeviceModel = {
		...base(entry, r, deviceName, t, concept),
		kind: 'device',
		status: pick(r.status, [
			'active',
			'completed',
			'entered-in-error',
			'intended',
			'stopped',
			'on-hold'
		] as const),
		statusLabel: statusWord(t, r.status),
		timing: isoDatePart(timing),
		timingLabel: r.timingPeriod
			? formatPeriod(r.timingPeriod, locale, t)
			: (formatFhirDate(timing, locale) ??
				(timingAbsent
					? t('format.usedSince', {
							date: wordOr(t, `absentReason.${timingAbsent}`, timingAbsent)
						})
					: undefined)),
		fields: []
	};
	m.enteredInError = r.status === 'entered-in-error';
	m.fields = [
		...field(t, 'device', m.title),
		...field(t, 'status', m.statusLabel),
		...field(t, 'timing', m.timingLabel)
	];
	return m;
}

const MISSING_FROM_ABSENT: Record<string, ObservationViewStatus> = {
	masked: 'masked',
	'asked-unknown': 'not-recorded',
	'not-asked': 'not-recorded',
	'not-performed': 'not-recorded',
	unknown: 'unavailable',
	'temp-unknown': 'unavailable',
	error: 'unavailable'
};

interface ValueParts {
	value: string;
	unit?: string;
	absent?: string;
}

function observationValue(o: Observation | ObservationComponent, ctx: FormatContext): ValueParts {
	const { locale, t } = ctx;
	if (o.valueQuantity) {
		const number = formatQuantityNumber(o.valueQuantity, locale);
		if (number) return { value: number, unit: o.valueQuantity.unit ?? o.valueQuantity.code };
		const reason = absentReasonOf(o.valueQuantity, 'value');
		if (reason) return { value: '', absent: reason };
		if (!o.dataAbsentReason)
			return { value: formatQuantityValue(o.valueQuantity, locale, true) ?? '' };
	}
	if (o.valueCodeableConcept) return { value: displayOf(o.valueCodeableConcept) ?? '' };
	if (typeof o.valueString === 'string') return { value: o.valueString };
	if (typeof o.valueBoolean === 'boolean')
		return { value: t(o.valueBoolean ? 'values.yes' : 'values.no') };
	if (typeof o.valueInteger === 'number') {
		const spelled = writtenNumber(o, 'valueInteger');
		return {
			value: spelled
				? formatWritten(spelled, locale)
				: new Intl.NumberFormat(locale).format(o.valueInteger)
		};
	}
	if (o.valueRange) return { value: formatRange(o.valueRange, locale, t, true) ?? '' };
	if (o.valueRatio) return { value: formatRatio(o.valueRatio, locale, true) ?? '' };
	if (o.valuePeriod)
		return { value: formatPeriod(o.valuePeriod, locale, t, formatResultDate) ?? '' };
	if (o.valueDateTime)
		return { value: formatResultDate(o.valueDateTime, locale) ?? o.valueDateTime };
	if (o.valueTime) return { value: o.valueTime };
	// Its readings are not drawn here; saying nothing would read as no result.
	if (o.valueSampledData) return { value: t('values.sampledData') };
	const absent = statusCodeOf(o.dataAbsentReason, DATA_ABSENT_REASON_SYSTEM);
	return { value: '', absent: absent ?? (o.dataAbsentReason ? 'unknown' : undefined) };
}

function interpretationOf(
	o: Observation | ObservationComponent,
	t: Translate
): { code?: string; label?: string } {
	const labels: string[] = [];
	let singleCode: string | undefined;
	for (const concept of Array.isArray(o.interpretation) ? o.interpretation : []) {
		const code = statusCodeOf(
			concept,
			'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation'
		);
		const words = displayOf(concept);
		const label = code ? wordOr(t, 'interpretation.' + code, words) : words;
		if (!label) continue;
		labels.push(label);
		singleCode = code;
	}
	// A single CSS flag must not stand for several different interpretations.
	return {
		code: labels.length === 1 ? singleCode : undefined,
		label: labels.join('; ') || undefined
	};
}

/**
 * The meter for a number against its reference range: the scale runs half a
 * range beyond each end of a two-sided range (or from 0 to half as far again
 * past a one-sided one), and always holds the value.
 */
export function meterOf(o: Observation | ObservationComponent): ObservationMeter | undefined {
	if (o.referenceRange?.length !== 1) return undefined;
	const value = o.valueQuantity?.value;
	const range = o.referenceRange[0];
	if (typeof value !== 'number' || !Number.isFinite(value) || !range) return undefined;
	const number = (q: { value?: number; unit?: string; code?: string } | undefined) =>
		typeof q?.value === 'number' && Number.isFinite(q.value) ? q.value : undefined;
	const sameUnit = (q: { unit?: string; code?: string } | undefined) =>
		!q ||
		(q.unit ?? q.code ?? o.valueQuantity?.unit ?? o.valueQuantity?.code) ===
			(o.valueQuantity?.unit ?? o.valueQuantity?.code);
	if (!sameUnit(range.low) || !sameUnit(range.high)) return undefined;
	const low = number(range.low);
	const high = number(range.high);
	if (low === undefined && high === undefined) return undefined;
	if (low !== undefined && high !== undefined && low >= high) return undefined;
	let min: number;
	let max: number;
	if (low !== undefined && high !== undefined) {
		const pad = (high - low) / 2;
		min = low - pad;
		max = high + pad;
	} else if (high !== undefined) {
		min = Math.min(0, high);
		max = Math.max(high * 1.5, high + 1);
	} else {
		min = Math.min(0, low!);
		max = Math.max(low! * 2, low! + 1);
	}
	return { value, min: Math.min(min, value), max: Math.max(max, value), low, high };
}

function referenceRangeOf(
	o: Observation | ObservationComponent,
	ctx: FormatContext
): string | undefined {
	const ranges = (Array.isArray(o.referenceRange) ? o.referenceRange : []).map((range) => {
		if (!range) return undefined;
		const bounds = formatRange(range, ctx.locale, ctx.t, true);
		const qualifiers = [
			displayOf(range.type),
			...(Array.isArray(range.appliesTo) ? range.appliesTo : []).map(displayOf),
			formatRange(range.age, ctx.locale, ctx.t, true)
		]
			.filter(Boolean)
			.join(', ');
		const value = [range.text?.trim(), bounds].filter(Boolean).join(' ');
		return value && qualifiers ? qualifiers + ': ' + value : value;
	});
	return ranges.filter(Boolean).join('; ') || undefined;
}

function observationStatus(
	status: string | undefined,
	absent: string | undefined,
	t: Translate
): { status: ObservationViewStatus; statusLabel?: string } {
	const final = !status || status === 'final';
	const mapped = absent ? (MISSING_FROM_ABSENT[absent] ?? 'unavailable') : undefined;
	const reason = mapped && wordOr(t, `absentReason.${absent}`, t(`state.${mapped}`));
	if (mapped && final) return { status: mapped, statusLabel: reason };
	const allowed = [
		'final',
		'preliminary',
		'amended',
		'corrected',
		'entered-in-error',
		'cancelled'
	] as const;
	const picked = pick(status, allowed);
	if (final) return { status: 'final' };
	// "registered" and "unknown" have no ObservationView state; they are shown
	// beside the value in words, as a provisional result. A reason for a missing
	// value is said after the status, never instead of it.
	return {
		status: picked ?? 'preliminary',
		statusLabel: [statusWord(t, status), reason].filter(Boolean).join(' · ')
	};
}

function observationModel(
	entry: ResolvedEntry,
	o: Observation,
	doc: IpsDocument,
	ctx: FormatContext,
	visited: Set<FhirResource> = new Set()
): ObservationModel {
	visited.add(o);
	const { t, locale } = ctx;
	const parts = observationValue(o, ctx);
	const interpretation = interpretationOf(o, t);
	const { status, statusLabel } = observationStatus(
		o.status,
		parts.value ? undefined : parts.absent,
		t
	);
	const effective =
		o.effectiveDateTime ?? o.effectivePeriod?.start ?? o.effectiveInstant ?? o.issued;
	const components: ObservationModel[] = (o.component ?? []).map((c, i) => {
		const cp = observationValue(c, ctx);
		const ci = interpretationOf(c, t);
		const cs = observationStatus(undefined, cp.value ? undefined : cp.absent, t);
		return {
			id: `${entry.fullUrl ?? entry.reference}#component-${i}`,
			resourceType: 'Observation',
			kind: 'observation',
			title: displayOf(c.code) ?? t('values.notStated'),
			codes: codesOf(c.code),
			resource: o,
			enteredInError: false,
			value: cp.value,
			unit: cp.unit,
			interpretation: ci.code,
			flagLabel: ci.label,
			range: referenceRangeOf(c, ctx),
			meter: meterOf(c),
			status: cs.status,
			statusLabel: cs.statusLabel,
			components: [],
			fields: []
		} satisfies ObservationModel;
	});
	// Members (Observation.hasMember) are listed as components of a panel.
	for (const member of o.hasMember ?? []) {
		const hit = doc.resolve(member.reference, entry.fullUrl, o);
		if (hit?.resourceType === 'Observation' && !visited.has(hit))
			components.push(
				withSource(
					observationModel(
						{ reference: member.reference ?? '', resource: hit },
						hit,
						doc,
						ctx,
						visited
					),
					t
				)
			);
	}
	const value = parts.value;
	// A component panel without a top-level value only hides the redundant "final" badge;
	// entered-in-error, preliminary, amended, cancelled, and masked statuses stay visible.
	const isPanel = !value && components.length > 0;
	const panelNormal =
		isPanel &&
		(!o.status || o.status === 'final') &&
		(status === 'final' || status === 'not-recorded');
	const m: ObservationModel = {
		...base(entry, o, displayOf(o.code), t, o.code),
		kind: 'observation',
		value,
		unit: parts.unit,
		interpretation: interpretation.code,
		flagLabel: interpretation.label,
		range: referenceRangeOf(o, ctx),
		meter: meterOf(o),
		status: panelNormal ? 'final' : status,
		statusLabel: panelNormal ? undefined : statusLabel,
		effective: isoDatePart(effective),
		effectiveLabel: o.effectivePeriod
			? formatPeriod(o.effectivePeriod, locale, t)
			: formatFhirDate(effective, locale),
		categoryLabel: displayOfAny(o.category),
		components,
		fields: []
	};
	m.enteredInError = o.status === 'entered-in-error';
	const valueText = observationText(m, t);
	m.fields = [
		...field(t, 'observation', m.title),
		...field(t, 'result', valueText),
		...field(t, 'referenceRange', m.range),
		...field(t, 'date', m.effectiveLabel)
	];
	return m;
}

/** An observation's value, unit, flag and status as one line of text. */
export function observationText(m: ObservationModel, t?: Translate): string {
	if (
		['cancelled', 'masked', 'not-recorded', 'unavailable'].includes(m.status) &&
		!m.value &&
		!m.components.length
	)
		return m.statusLabel ?? '';
	const main = [
		m.value && m.unit ? `${m.value}\u00a0${m.unit}` : m.value,
		m.flagLabel,
		m.status !== 'final' ? m.statusLabel : undefined
	]
		.filter(Boolean)
		.join(' ');
	const parts = m.components.map((c) => {
		const detail = [
			observationText(c, t),
			c.range && t && t('fields.referenceRange') + ': ' + c.range,
			c.sourceLabel
		];
		return c.title + ': ' + detail.filter(Boolean).join(' · ');
	});
	return [main, ...parts].filter(Boolean).join('; ');
}

function reportModel(
	entry: ResolvedEntry,
	r: DiagnosticReport,
	doc: IpsDocument,
	ctx: FormatContext
): ReportModel {
	const { t, locale } = ctx;
	const effective = r.effectiveDateTime ?? r.effectivePeriod?.start ?? r.issued;
	const results: ObservationModel[] = [];
	for (const ref of r.result ?? []) {
		const hit = doc.resolve(ref.reference, entry.fullUrl, r);
		if (hit?.resourceType === 'Observation')
			results.push(
				withSource(
					observationModel({ reference: ref.reference ?? '', resource: hit }, hit, doc, ctx),
					t
				)
			);
	}
	const m: ReportModel = {
		...base(entry, r, displayOf(r.code), t, r.code),
		kind: 'report',
		statusLabel: r.status && r.status !== 'final' ? statusWord(t, r.status) : undefined,
		effective: isoDatePart(effective),
		effectiveLabel: formatFhirDate(effective, locale),
		results,
		conclusion:
			(typeof r.conclusion === 'string' && r.conclusion.trim()) || displayOfAny(r.conclusionCode),
		fields: []
	};
	m.enteredInError = r.status === 'entered-in-error';
	m.fields = [
		...field(t, 'report', m.title),
		...field(t, 'status', m.statusLabel),
		...field(t, 'date', m.effectiveLabel),
		...field(t, 'conclusion', m.conclusion)
	];
	return m;
}

function alertModel(entry: ResolvedEntry, r: Flag, ctx: FormatContext): AlertModel {
	const { t, locale } = ctx;
	const m: AlertModel = {
		...base(entry, r, displayOf(r.code), t, r.code),
		kind: 'alert',
		status: r.status,
		statusLabel: statusWord(t, r.status),
		categoryLabel: displayOfAny(r.category),
		periodLabel: formatPeriod(r.period, locale, t),
		active: r.status === 'active',
		fields: []
	};
	m.enteredInError = r.status === 'entered-in-error';
	m.fields = [
		...field(t, 'alert', m.title),
		...field(t, 'category', m.categoryLabel),
		...field(t, 'status', m.statusLabel),
		...field(t, 'period', m.periodLabel)
	];
	return m;
}

/** Retain the parent/child numbering of exceptions without inferring a decision. */
function consentDescription(root: Consent['provision'], t: Translate): string | undefined {
	if (!root) return undefined;
	const pending = [
		{ node: root, path: Array.isArray(root.provision) && root.provision.length ? '1' : '' }
	];
	const lines: string[] = [];
	while (pending.length) {
		const { node, path } = pending.pop()!;
		const type = node.type ? wordOr(t, 'consentProvision.' + node.type, node.type) : undefined;
		const scope = [node.action, node.code]
			.flatMap((items) => (Array.isArray(items) ? items : []))
			.map(displayOf)
			.filter(Boolean);
		if (node.period?.start || node.period?.end)
			scope.push((node.period.start || '…') + ' – ' + (node.period.end || '…'));
		const line = [type, scope.join(', ')].filter(Boolean).join(': ');
		if (line) lines.push(path ? path + ' ' + line : line);
		const children = Array.isArray(node.provision) ? node.provision : [];
		for (let i = children.length - 1; i >= 0; i--)
			if (children[i]) pending.push({ node: children[i], path: path + '.' + (i + 1) });
	}
	return lines.join('; ') || undefined;
}

function genericModel(
	entry: ResolvedEntry,
	r: FhirResource,
	doc: IpsDocument,
	ctx: FormatContext
): GenericModel {
	const { t, locale } = ctx;
	let title: string | undefined;
	let concept: CodeableConcept | undefined;
	let status: string | undefined;
	let date: string | undefined;
	let dateLabel: string | undefined;
	let description: string | undefined;
	let forecastLabel: string | undefined;
	const extra: Field[] = [];
	switch (r.resourceType) {
		case 'Consent': {
			const c = r as Consent;
			concept = c.category?.[0];
			title = displayOfAny(c.category) ?? displayOf(c.scope);
			status = c.status;
			date = c.dateTime;
			description = consentDescription(c.provision, t);
			const source = c.sourceReference
				? doc.resolve(c.sourceReference.reference, entry.fullUrl, c)
				: undefined;
			if (source?.resourceType === 'DocumentReference') {
				const docRef = source as DocumentReference;
				extra.push(
					...field(
						t,
						'sourceDocument',
						docRef.content?.[0]?.attachment?.title ?? displayOf(docRef.type)
					)
				);
			}
			break;
		}
		case 'CarePlan': {
			const c = r as CarePlan;
			concept = c.category?.[0];
			title = c.title ?? c.description ?? displayOfAny(c.category);
			if (c.title && c.description) description = c.description;
			status = c.status;
			dateLabel = formatPeriod(c.period, locale, t);
			date = c.period?.start ?? c.period?.end ?? c.created;
			extra.push(...field(t, 'activities', activityWords(c, entry, doc, t)));
			break;
		}
		case 'ClinicalImpression': {
			const c = r as ClinicalImpression;
			concept = c.code;
			title = displayOf(c.code) ?? c.description ?? c.summary;
			description = c.summary;
			status = c.status;
			date = c.effectiveDateTime ?? c.date;
			const findings = (c.finding ?? [])
				.map((f) => displayOf(f.itemCodeableConcept) ?? f.itemReference?.display)
				.filter((s): s is string => !!s);
			if (findings.length) extra.push(...field(t, 'findings', findings.join(', ')));
			break;
		}
		case 'FamilyMemberHistory': {
			const h = r as FamilyMemberHistory;
			concept = h.relationship;
			title = displayOf(h.relationship);
			status = h.status;
			date = h.date;
			description = displayOf(h.dataAbsentReason);
			const conditions = (Array.isArray(h.condition) ? h.condition : [])
				.filter((c) => !!c)
				.map((c) => {
					const name = displayOf(c.code) ?? t('values.notStated');
					const onset = timingText(
						ctx,
						undefined,
						c.onsetPeriod,
						c.onsetAge,
						c.onsetRange,
						c.onsetString
					);
					return onset ? `${name} (${onset})` : name;
				});
			extra.push(...field(t, 'condition', conditions.join('; ') || undefined));
			break;
		}
		case 'DocumentReference': {
			const d = r as DocumentReference;
			concept = d.type;
			title = d.description ?? d.content?.[0]?.attachment?.title ?? displayOf(d.type);
			status = d.status;
			date = d.date;
			break;
		}
		case 'ImmunizationRecommendation': {
			const ir = r as ImmunizationRecommendation;
			const forecasts = (ir.recommendation ?? []).map((rec) => {
				const vaccine =
					(rec.vaccineCode ?? []).map(displayOf).filter(Boolean).join(', ') ||
					displayOf(rec.targetDisease);
				const forecast = displayOf(rec.forecastStatus);
				const contraindicated =
					(rec.contraindicatedVaccineCode ?? []).map(displayOf).filter(Boolean).join(', ') ||
					undefined;
				return { vaccine, forecast, contraindicated };
			});
			if (forecasts.length > 1) {
				title =
					forecasts
						.map(({ vaccine, forecast, contraindicated }) =>
							[
								vaccine,
								forecast,
								contraindicated && t('fields.contraindicated') + ': ' + contraindicated
							]
								.filter(Boolean)
								.join(' — ')
						)
						.filter(Boolean)
						.join('; ') || undefined;
				date = ir.date;
			} else {
				const rec = ir.recommendation?.[0];
				concept = rec?.vaccineCode?.[0] ?? rec?.targetDisease;
				title = forecasts[0]?.vaccine;
				extra.push(...field(t, 'contraindicated', forecasts[0]?.contraindicated));
				status = codeOf(rec?.forecastStatus);
				if (status) forecastLabel = forecasts[0]?.forecast;
				else description = forecasts[0]?.forecast;
				date = rec?.dateCriterion?.[0]?.value ?? ir.date;
			}
			break;
		}
		default: {
			const any = r as unknown as Record<string, unknown>;
			concept =
				(any.code as CodeableConcept | undefined) ?? (any.type as CodeableConcept | undefined);
			title =
				displayOf(concept) ??
				(typeof any.title === 'string' ? any.title : undefined) ??
				(typeof any.description === 'string' ? any.description : undefined) ??
				(typeof any.name === 'string' ? any.name : undefined);
			status = typeof any.status === 'string' ? any.status : undefined;
			date = (['date', 'effectiveDateTime', 'recordedDate', 'issued'] as const)
				.map((k) => any[k])
				.find((v): v is string => typeof v === 'string');
		}
	}
	const m: GenericModel = {
		...base(entry, r, title ?? t('values.resourceOfType', { type: r.resourceType }), t, concept),
		kind: 'generic',
		status,
		statusLabel: forecastLabel ?? statusWord(t, status),
		documentWords: forecastLabel ? ['status'] : [],
		date: isoDatePart(date),
		dateLabel: dateLabel ?? formatFhirDate(date, locale),
		description,
		fields: []
	};
	m.enteredInError = status === 'entered-in-error';
	m.fields = [
		...field(t, 'item', m.title),
		...field(t, 'description', m.description),
		...field(t, 'status', m.statusLabel),
		...field(t, 'date', m.dateLabel),
		...extra
	];
	return m;
}

/** A care plan's activities, each with its status; a refused one says so first. */
function activityWords(
	plan: CarePlan,
	entry: ResolvedEntry,
	doc: IpsDocument,
	t: Translate
): string | undefined {
	let unread = 0;
	const words: string[] = [];
	for (const activity of Array.isArray(plan.activity) ? plan.activity : []) {
		const detail = activity?.detail;
		const reference = activity?.reference;
		// One shape for what is written here and what the reference points to.
		const target = (detail ?? doc.resolve(reference?.reference, entry.fullUrl, plan)) as unknown as
			| {
					code?: CodeableConcept;
					description?: unknown;
					status?: string;
					doNotPerform?: unknown;
					kind?: string;
					resourceType?: string;
					productCodeableConcept?: CodeableConcept;
					productReference?: Reference;
					medicationCodeableConcept?: CodeableConcept;
					medicationReference?: Reference;
			  }
			| undefined;
		// What a reference points to but cannot be found may itself be a refusal.
		const lost = !target && !!reference;
		const medication = target?.medicationReference
			? doc.resolve(target.medicationReference.reference, undefined, target as FhirResource)
			: undefined;
		const name =
			displayOf(target?.code) ??
			displayOf(medicationSource(target?.medicationCodeableConcept, medication).concept) ??
			nonblank(target?.description) ??
			displayOf(target?.productCodeableConcept) ??
			nonblank(target?.productReference?.display) ??
			nonblank(reference?.display);
		const refused = target?.doNotPerform === true;
		if (!name && !refused) {
			unread++;
			continue;
		}
		const medicine =
			!!(target?.productCodeableConcept || target?.productReference) ||
			target?.kind === 'MedicationRequest' ||
			target?.resourceType === 'MedicationRequest';
		const status = statusWord(t, target?.status);
		words.push(
			(refused ? t(medicine ? 'values.doNotGive' : 'values.doNotDo') + ': ' : '') +
				(name ?? t('values.notStated')) +
				(status ? ` (${status})` : '') +
				(lost ? ` (${t('values.partNotRead')})` : '')
		);
	}
	if (unread) words.push(t('values.activitiesNotShown', { count: unread }));
	return words.join('; ') || undefined;
}

/** True when the entry, or an activity of a care plan, says not to do or give something. */
export function holdsRefusal(model: EntryModel): boolean {
	if (model.notToBeDone) return true;
	const plan = model.resource;
	return (
		plan.resourceType === 'CarePlan' &&
		Array.isArray(plan.activity) &&
		plan.activity.some((a) => a?.detail?.doNotPerform === true)
	);
}

const MEDICINE_TYPES = ['MedicationRequest', 'MedicationStatement'];

/** What must be said beside an entry wherever it is shown: a refusal, or a part unread. */
function addWarnings(model: EntryModel, t: Translate): void {
	const resource = model.resource as FhirResource & { doNotPerform?: unknown };
	const added: Field[] = [];
	if (resource.doNotPerform === true) {
		model.notToBeDone = t(
			MEDICINE_TYPES.includes(resource.resourceType) ? 'values.doNotGive' : 'values.doNotDo'
		);
		added.push(...field(t, 'instruction', model.notToBeDone));
	}
	if (hasMalformedCoding(resource)) {
		model.notice = t('values.partNotRead');
		const type = resource.resourceType;
		// With no name left, the entry is named as one that could not be shown. An
		// unnamed allergy stays an allergy, "Not stated", beside its criticality.
		if (
			(model.title === t('values.notStated') && model.kind !== 'allergy') ||
			model.title === t('values.resourceOfType', { type })
		) {
			model.title = t('values.resourceUnreadable', { type });
			if (model.fields[0]) model.fields[0] = { ...model.fields[0], value: model.title };
		}
		added.push(...field(t, 'notice', model.notice));
	}
	model.fields.splice(1, 0, ...added);
}

/** What a person said of themselves never reads as a clinician's entry (spec §6.12). */
function withSource<T extends EntryModel>(model: T, t: Translate): T {
	addWarnings(model, t);
	if (patientAsserted(model.resource)) {
		model.sourceLabel = t('values.patientStated');
		model.fields.push(...field(t, 'source', model.sourceLabel));
	}
	return model;
}

/** The view model of one resolved entry. */
export function modelOf(entry: ResolvedEntry, doc: IpsDocument, ctx: FormatContext): EntryModel {
	// Check malformed repeating fields before formatting. Reader and translation
	// defects must reach the error boundary, even when they throw TypeError.
	const resource = entry.resource;
	if (
		(resource?.resourceType === 'DiagnosticReport' &&
			(invalidList(resource.result) || invalidList(resource.conclusionCode))) ||
		(resource?.resourceType === 'ImmunizationRecommendation' &&
			(invalidList(resource.recommendation) ||
				resource.recommendation?.some(
					(rec) => invalidList(rec.vaccineCode) || invalidList(rec.contraindicatedVaccineCode)
				))) ||
		(resource?.resourceType === 'Observation' &&
			(invalidList(resource.component) ||
				invalidList(resource.hasMember) ||
				invalidList(resource.interpretation) ||
				invalidList(resource.referenceRange)))
	)
		return unreadableModel(entry, ctx.t);
	return withSource(kindOf(entry, doc, ctx), ctx.t);
}

function unreadableModel(entry: ResolvedEntry, t: Translate): GenericModel {
	const resource = entry.resource as FhirResource;
	const title = t('values.resourceUnreadable', { type: String(resource.resourceType) });
	return {
		...base(entry, resource, title, t),
		kind: 'generic',
		fields: field(t, 'item', title)
	};
}

function kindOf(entry: ResolvedEntry, doc: IpsDocument, ctx: FormatContext): EntryModel {
	const r = entry.resource as FhirResource;
	switch (r.resourceType) {
		case 'AllergyIntolerance':
			return allergyModel(entry, r, ctx);
		case 'MedicationStatement':
		case 'MedicationRequest':
			return medicationModel(entry, r, doc, ctx);
		case 'Condition':
			return problemModel(entry, r, ctx);
		case 'Immunization':
			return immunizationModel(entry, r, doc, ctx);
		case 'Procedure':
			return procedureModel(entry, r, ctx);
		case 'DeviceUseStatement':
			return deviceModel(entry, r, doc, ctx);
		case 'Observation':
			return observationModel(entry, r, doc, ctx);
		case 'DiagnosticReport':
			return reportModel(entry, r, doc, ctx);
		case 'Flag':
			return alertModel(entry, r, ctx);
		default:
			return genericModel(entry, r, doc, ctx);
	}
}

/** Models of every clinical entry in a section, in document order. */
export function sectionModels(
	section: IpsSection,
	doc: IpsDocument,
	ctx: FormatContext
): EntryModel[] {
	// An Observation that a DiagnosticReport in the same section groups is shown
	// under that report, not twice.
	const grouped = new Set<FhirResource>();
	for (const e of section.entries)
		if (e.resource?.resourceType === 'DiagnosticReport')
			for (const ref of Array.isArray(e.resource.result) ? e.resource.result : []) {
				const hit = doc.resolve(ref?.reference, e.fullUrl, e.resource);
				if (hit?.resourceType === 'Observation') grouped.add(hit);
			}
	const models = section.entries.map((e) => (e.resource ? modelOf(e, doc, ctx) : undefined));
	// A report that could not be shown shows no results: they then stand for themselves.
	const unread = section.entries.some(
		(e, i) => e.resource?.resourceType === 'DiagnosticReport' && models[i]?.kind !== 'report'
	);
	return models.filter((m): m is EntryModel => !!m && (unread || !grouped.has(m.resource)));
}

/**
 * Scoped absence statements (e.g. "No known food allergy") that appear alongside
 * clinical entries in a known section, kept separate from active danger-box items.
 */
export function scopedAbsentModels(
	section: IpsSection,
	doc: IpsDocument,
	ctx: FormatContext
): EntryModel[] {
	if (section.state !== 'known' || section.absentEntries.length === 0) return [];
	return section.absentEntries.filter((e) => e.resource).map((e) => modelOf(e, doc, ctx));
}

/** What the danger box says of one Alerts or Allergies section (F-VIEW-1, F-EXP-3). */
export interface DangerContent {
	/** The section's own kind of entry that is active, in document order. */
	active: (AllergyModel | AlertModel)[];
	/** Entries of another type, such as a Condition: shown by name, never dropped. */
	others: EntryModel[];
	/** True only when every entry was found and read, and none of them is active. */
	noneActive: boolean;
	/** How many entries are in neither list: inactive, resolved, refuted or entered in error. */
	inactive: number;
}

export function dangerContent(
	section: IpsSection,
	doc: IpsDocument,
	ctx: FormatContext
): DangerContent {
	const models = section.state === 'known' ? sectionModels(section, doc, ctx) : [];
	const kind = section.key === 'alerts' ? 'alert' : 'allergy';
	const active = models.filter((m): m is AllergyModel | AlertModel => {
		if (m.kind !== kind) return false;
		if (m.kind === 'alert') return m.active;
		return (
			m.kind === 'allergy' &&
			m.clinicalStatus !== 'inactive' &&
			m.clinicalStatus !== 'resolved' &&
			m.verificationStatus !== 'refuted' &&
			!m.enteredInError
		);
	});
	const others = models.filter((m) => m.kind !== kind && !m.enteredInError);
	return {
		active,
		others,
		inactive: models.length - active.length - others.length,
		noneActive:
			section.state === 'known' &&
			active.length === 0 &&
			others.length === 0 &&
			section.unresolved.length === 0
	};
}

/** A section's heading, with the title its author gave it where that says something else. */
export function sectionHeading(section: IpsSection, t: Translate): string {
	const title = t(`sections.${section.key}.title`);
	const own = nonblank(section.documentTitle);
	return own && own.toLocaleLowerCase() !== title.toLocaleLowerCase() ? `${title} “${own}”` : title;
}

/** Words for a section's state, used by every renderer and export alike. */
export function stateLabel(section: IpsSection, t: Translate): string {
	if (section.state === 'omitted') return t('state.omitted');
	if (
		section.narrativeOnly ||
		(section.state === 'known' && !section.entries?.length && section.narrative)
	)
		return t('state.narrativeOnly');
	if (section.state === 'known') return t('state.known');
	if (section.absentEntries.length > 0) {
		// "No known allergies" as the document coded it, in the document's words.
		const stated = t('values.patientStated');
		const words = section.absentEntries
			.map((e) => {
				if (!e.resource) return undefined;
				const label = displayOf(primaryConceptOf(e.resource));
				return label && (patientAsserted(e.resource) ? `${label} (${stated})` : label);
			})
			.filter((s): s is string => !!s);
		if (words.length) return `${t(`state.${section.state}`)}: ${[...new Set(words)].join(', ')}`;
		if (section.absentEntries.some((e) => e.resource && patientAsserted(e.resource)))
			return `${t(`state.${section.state}`)} (${stated})`;
	}
	const reason = section.emptyReason;
	if (reason) {
		const coding = emptyReasonCoding(reason);
		const code = coding?.code;
		const base = code
			? wordOr(t, `emptyReason.${code}`, t(`state.${section.state}`))
			: t(`state.${section.state}`);
		const text = reason.text?.trim() || coding?.display || displayOf(reason);
		return text && text !== base ? t('state.withReason', { state: base, reason: text }) : base;
	}
	if (section.unresolved.length > 0) return t('state.unresolved');
	return t(`state.${section.state}`);
}

function primaryConceptOf(r: FhirResource): CodeableConcept | undefined {
	switch (r.resourceType) {
		case 'AllergyIntolerance':
		case 'Condition':
		case 'Procedure':
			return r.code;
		case 'MedicationStatement':
		case 'MedicationRequest':
			return r.medicationCodeableConcept;
		case 'Immunization':
			return r.vaccineCode;
		default:
			return undefined;
	}
}
