// Formatting FHIR datatypes for people (spec §6.3 F-VIEW-7, P2-T7).
//
// These decide how a value is written, never what it is: no unit conversion,
// no rounding, no terminology lookups. Quantities go through Lily's
// formatQuantity (no trailing zero, a leading zero, a no-break space before
// the unit, the comparator kept). Dates write the month as text so a date
// cannot be read two ways.
import {
	ageParts,
	formatQuantity,
	type QuantityComparator
} from '@lilydesignsystem/svelte-headless';
import type {
	AllergyIntolerance,
	CodeableConcept,
	Coding,
	Dosage,
	FhirResource,
	HumanName,
	Identifier,
	Medication,
	Period,
	Quantity,
	Range,
	Ratio
} from 'fhir/r4';
import { formatWritten, writtenNumber } from './decimals.ts';
import type { Translate } from './types.ts';

const SYSTEM_LABELS: Record<string, string> = {
	'http://snomed.info/sct': 'SNOMED CT',
	'http://loinc.org': 'LOINC',
	'http://www.whocc.no/atc': 'ATC',
	'http://hl7.org/fhir/sid/icd-10': 'ICD-10',
	'http://hl7.org/fhir/sid/icd-10-cm': 'ICD-10-CM',
	'http://id.who.int/icd/release/11/mms': 'ICD-11',
	'http://hl7.org/fhir/sid/cvx': 'CVX',
	'http://www.nlm.nih.gov/research/umls/rxnorm': 'RxNorm',
	'http://unitsofmeasure.org': 'UCUM',
	'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips': 'IPS absent/unknown',
	'http://terminology.hl7.org/CodeSystem/list-empty-reason': 'List empty reason',
	'http://terminology.hl7.org/CodeSystem/data-absent-reason': 'Data absent reason',
	'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation':
		'v3 ObservationInterpretation',
	'http://terminology.hl7.org/CodeSystem/v3-ActCode': 'v3 ActCode',
	'http://terminology.hl7.org/CodeSystem/v3-Confidentiality': 'v3 Confidentiality',
	'http://standardterms.edqm.eu': 'EDQM',
	'urn:oid:1.2.36.1.2001.1005.17': 'AMT',
	'http://hl7.org/fhir/sid/ndc': 'NDC',
	'http://hl7.org/fhir/sid/us-ssn': 'US SSN',
	'https://fhir.nhs.uk/Id/nhs-number': 'NHS number'
};

/** A short name for a code system URI; the URI itself when it has none. */
export function systemLabel(system: string | undefined): string {
	if (!system) return '';
	return Object.hasOwn(SYSTEM_LABELS, system) ? SYSTEM_LABELS[system] : system;
}

/** A malformed or blank string cannot displace a readable fallback. */
export function nonblank(value: unknown): string | undefined {
	return typeof value === 'string' ? value.trim() || undefined : undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** A concept's codings, whatever shape the document gave them: only objects in a list. */
export function codingsOf(concept: CodeableConcept | undefined): Coding[] {
	const codings: unknown = concept?.coding;
	return Array.isArray(codings) ? (codings.filter(isRecord) as Coding[]) : [];
}

/** True when some `coding` anywhere in `value` is not a list of codings. */
export function hasMalformedCoding(value: unknown): boolean {
	const pending: unknown[] = [value];
	const seen = new Set<unknown>();
	while (pending.length) {
		const node = pending.pop();
		if (typeof node !== 'object' || node === null || seen.has(node)) continue;
		seen.add(node);
		for (const [key, child] of Object.entries(node)) {
			if (
				key === 'coding' &&
				(!Array.isArray(child) || child.some((c) => c !== null && !isRecord(c)))
			)
				return true;
			pending.push(child);
		}
	}
	return false;
}

/** Coding.display, then CodeableConcept.text, then system|code. */
export function displayOf(concept: CodeableConcept | undefined): string | undefined {
	let fallback: string | undefined;
	for (const coding of codingsOf(concept)) {
		const display = nonblank(coding.display);
		if (display) return display;
		const code = nonblank(coding.code);
		if (!fallback && code) {
			const system = nonblank(coding.system);
			fallback = system ? `${systemLabel(system)}|${code}` : code;
		}
	}
	return nonblank(concept?.text) ?? fallback;
}

/** The entry and editor must agree even when a reaction is the only source of a name. */
export function allergySubstance(r: AllergyIntolerance): string | undefined {
	const name = displayOf(r.code);
	if (name || !Array.isArray(r.reaction)) return name;
	for (const reaction of r.reaction) {
		const words = displayOf(reaction?.substance);
		if (words) return words;
	}
	return undefined;
}

/** Use one source for the medicine's name, absence, form and strength, including in the editor. */
export function medicationSource(
	inline: CodeableConcept | undefined,
	target: FhirResource | undefined
): { concept?: CodeableConcept; med?: Medication } {
	if (displayOf(inline)) return { concept: inline };
	return target?.resourceType === 'Medication' ? { concept: target.code, med: target } : {};
}

/** The display of the first of several concepts that has one. */
export function displayOfAny(
	concepts: (CodeableConcept | undefined)[] | undefined
): string | undefined {
	for (const c of Array.isArray(concepts) ? concepts : []) {
		const d = displayOf(c);
		if (d) return d;
	}
	return undefined;
}

/** First code of a concept, optionally limited to one system. */
export function codeOf(concept: CodeableConcept | undefined, system?: string): string | undefined {
	return codingsOf(concept).find((c) => c.code && (!system || c.system === system))?.code;
}

export const ALLERGY_CLINICAL_SYSTEM =
	'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical';
export const ALLERGY_VERIFICATION_SYSTEM =
	'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification';
export const CONDITION_CLINICAL_SYSTEM = 'http://terminology.hl7.org/CodeSystem/condition-clinical';
export const CONDITION_VERIFICATION_SYSTEM =
	'http://terminology.hl7.org/CodeSystem/condition-ver-status';

/**
 * Code of a status concept from `system`, or a bare coding without a system
 * when none matches `system`. A coding from another system is ignored.
 */
export function statusCodeOf(
	concept: CodeableConcept | undefined,
	system: string
): string | undefined {
	const codings = codingsOf(concept);
	return (
		codings.find((c) => c.system === system && c.code)?.code ??
		codings.find((c) => !c.system && c.code)?.code
	);
}

/** "Patient asserted": the security label of what the person said, not a clinician (spec §6.12). */
export const PATIENT_ASSERTED = {
	system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationValue',
	code: 'PATAST',
	display: 'patient asserted'
};

export function patientAsserted(resource: FhirResource): boolean {
	const labels = resource.meta?.security;
	return (
		Array.isArray(labels) &&
		labels.some((l) => l?.system === PATIENT_ASSERTED.system && l.code === PATIENT_ASSERTED.code)
	);
}

export interface CodeLabel {
	system: string;
	code: string;
}

/** Every system and code in a concept, for the "Show codes" view. */
export function codesOf(concept: CodeableConcept | undefined): CodeLabel[] {
	return codingsOf(concept)
		.filter((c) => c.code)
		.map((c) => ({ system: systemLabel(c.system), code: c.code as string }));
}

/** "SNOMED CT 373270004 · ATC J01CA04" */
export function codesText(codes: CodeLabel[]): string {
	return codes.map((c) => (c.system ? `${c.system} ${c.code}` : c.code)).join(' · ');
}

const DATE_ONLY = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/;

/** Parse only calendar dates whose UTC components round-trip at the supplied precision. */
function calendarDate(value: string | undefined): Date | undefined {
	if (typeof value !== 'string' || !DATE_ONLY.test(value) || value.startsWith('0000'))
		return undefined;
	const date = new Date(value);
	// Date accepts some nonexistent days and moves them into the next month.
	return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : undefined;
}

/** A localized FHIR date at its original precision, or undefined for invalid input. */
export function formatCalendarDate(value: string | undefined, locale: string): string | undefined {
	const date = calendarDate(value);
	if (!value || !date) return undefined;
	const options: Intl.DateTimeFormatOptions = { timeZone: 'UTC', year: 'numeric' };
	if (value.length >= 7) options.month = 'short';
	if (value.length === 10) options.day = 'numeric';
	try {
		return new Intl.DateTimeFormat(locale, options).format(date);
	} catch {
		return value;
	}
}

/** The 24-hour clock everywhere but where 12-hour is the norm; chosen on purpose. */
function hourCycleFor(locale: string): 'h12' | 'h23' {
	return /^en-(US|CA|AU|NZ|PH|IN)$/i.test(locale) ? 'h12' : 'h23';
}

const FHIR_TIME = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/**
 * A FHIR date or dateTime in the UI locale: "2017", "Jan 2017",
 * "12 Jan 2017", or with a time. Partial dates stay partial; nothing is
 * invented. An unparseable value is returned as supplied.
 */
export function formatFhirDate(value: string | undefined, locale: string): string | undefined {
	if (typeof value !== 'string' || !value) return undefined;
	if (value[10] !== 'T') return formatCalendarDate(value, locale) ?? value;
	// Keep the written day and clock time, even across a UTC midnight.
	if (!calendarDate(value.slice(0, 10)) || !FHIR_TIME.test(value.slice(11))) return value;
	try {
		const zone = value.endsWith('Z') ? 'Z' : value.slice(-6);
		const date = new Date(value.slice(0, -zone.length) + 'Z');
		const local = new Intl.DateTimeFormat(locale, {
			timeZone: 'UTC',
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: hourCycleFor(locale)
		}).format(date);
		return local + ' ' + (zone === 'Z' ? 'UTC' : zone);
	} catch {
		return value;
	}
}

/** The date part of a FHIR date/dateTime as YYYY[-MM[-DD]], for <time datetime>. */
export function isoDatePart(value: string | undefined): string | undefined {
	if (!value) return undefined;
	return /^\d{4}(-\d{2}(-\d{2})?)?/.exec(value)?.[0];
}

/** A result can distinguish instants within a second. Never round its clock through Date. */
export function formatResultDate(value: string | undefined, locale: string): string | undefined {
	if (typeof value !== 'string' || value[10] !== 'T') return formatFhirDate(value, locale);
	const date = formatCalendarDate(value.slice(0, 10), locale);
	const time = value.slice(11);
	if (!date || !FHIR_TIME.test(time)) return value;
	const zone = time.endsWith('Z') ? 'Z' : time.slice(-6);
	return date + ' ' + time.slice(0, -zone.length) + ' ' + (zone === 'Z' ? 'UTC' : zone);
}

export function formatPeriod(
	period: Period | undefined,
	locale: string,
	t: Translate,
	formatDate = formatFhirDate
): string | undefined {
	if (!period) return undefined;
	const start = formatDate(period.start, locale);
	const end = formatDate(period.end, locale);
	if (start && end) return t('format.periodRange', { start, end });
	if (start) return t('format.periodFrom', { start });
	if (end) return t('format.periodUntil', { end });
	return undefined;
}

const COMPARATORS = new Set(['<', '<=', '>=', '>']);

/** The quantity's comparator when it is one FHIR defines (`ad` and others are dropped). */
function comparatorOf(quantity: Quantity): QuantityComparator | undefined {
	return COMPARATORS.has(quantity.comparator ?? '')
		? (quantity.comparator as QuantityComparator)
		: undefined;
}

const COMPARATOR_SIGN: Record<QuantityComparator, string> = {
	'<': '<',
	'<=': '≤',
	'>=': '≥',
	'>': '>',
	'~': '≈'
};

/**
 * A laboratory result with every digit it was written with (F-VIEW-8), or
 * undefined when the number itself says it all.
 */
function exactQuantity(quantity: Quantity, unit: string, locale: string): string | undefined {
	const spelled = writtenNumber(quantity);
	if (spelled === undefined) return undefined;
	const comparator = comparatorOf(quantity);
	const number = (comparator ? COMPARATOR_SIGN[comparator] : '') + formatWritten(spelled, locale);
	return unit ? `${number}\xa0${unit}` : number;
}

/** The Lily wording; a number with more decimal places than Intl can write (1e-120) as it is. */
function quantityText(
	value: number,
	unit: string,
	locale: string,
	comparator: QuantityComparator | undefined
): string {
	try {
		return formatQuantity(value, unit, locale, comparator);
	} catch {
		const number = (comparator ? COMPARATOR_SIGN[comparator] : '') + String(value);
		return unit ? `${number}\xa0${unit}` : number;
	}
}

/**
 * "5 mg", "<5 mmol/L"; falls back to the raw value when it is not a number.
 * `exact` is for results, which keep trailing zeros; a dose never does.
 */
export function formatQuantityValue(
	quantity: Quantity | undefined,
	locale: string,
	exact = false
): string | undefined {
	if (!quantity) return undefined;
	const unit = nonblank(quantity.unit) ?? nonblank(quantity.code) ?? '';
	const written = exact && exactQuantity(quantity, unit, locale);
	if (written) return written;
	if (typeof quantity.value !== 'number' || !Number.isFinite(quantity.value))
		return unit || undefined;
	return quantityText(quantity.value, unit, locale, comparatorOf(quantity));
}

/** A result's number only, for ObservationView's value prop (the unit goes separately). */
export function formatQuantityNumber(
	quantity: Quantity | undefined,
	locale: string
): string | undefined {
	if (!quantity) return undefined;
	const written = exactQuantity(quantity, '', locale);
	if (written) return written;
	if (typeof quantity.value !== 'number' || !Number.isFinite(quantity.value)) return undefined;
	return quantityText(quantity.value, '', locale, comparatorOf(quantity));
}

export function formatRange(
	range: Range | undefined,
	locale: string,
	t: Translate,
	exact = false
): string | undefined {
	if (!range) return undefined;
	const low = formatQuantityValue(range.low, locale, exact);
	const high = formatQuantityValue(range.high, locale, exact);
	if (low && high) return t('format.rangeBetween', { low, high });
	if (low) return t('format.rangeAtLeast', { low });
	if (high) return t('format.rangeAtMost', { high });
	return undefined;
}

export function formatRatio(
	ratio: Ratio | undefined,
	locale: string,
	exact = false
): string | undefined {
	if (!ratio) return undefined;
	const n = formatQuantityValue(ratio.numerator, locale, exact);
	const d = formatQuantityValue(ratio.denominator, locale, exact);
	if (n && d) return `${n} / ${d}`;
	return n ?? d;
}

function nameParts(parts: unknown): string[] {
	return Array.isArray(parts)
		? parts
				.filter((part): part is string => typeof part === 'string')
				.map((part) => part.trim())
				.filter(Boolean)
		: [];
}

function nameText(name: HumanName): string | undefined {
	const text = typeof name.text === 'string' ? name.text.trim() : '';
	if (text) return text;
	const core = [...nameParts(name.given), ...nameParts([name.family])];
	if (!core.length) return undefined;
	return [...nameParts(name.prefix), ...core, ...nameParts(name.suffix)].join(' ');
}

/** First readable name in each use category, in the same order as the mobile readers. */
export function chosenName(names: HumanName[] | undefined): HumanName | undefined {
	if (!Array.isArray(names)) return undefined;
	let usual: HumanName | undefined;
	let other: HumanName | undefined;
	let historical: HumanName | undefined;
	for (const name of names) {
		if (!name || !nameText(name)) continue;
		if (name.use === 'official') return name;
		if (name.use === 'usual') usual ??= name;
		else if (name.use === 'old' || name.use === 'maiden') historical ??= name;
		else other ??= name;
	}
	return usual ?? other ?? historical;
}

export function formatHumanName(names: HumanName[] | undefined): string | undefined {
	const name = chosenName(names);
	return name && nameText(name);
}

export interface IdentifierLabel {
	system: string;
	value: string;
	type?: string;
}

/** "A1", or "B2 (MRN)" by its type, else its system, when it has one. */
export function identifierText(identifier: IdentifierLabel): string {
	const label = identifier.type ?? identifier.system;
	return label ? `${identifier.value} (${label})` : identifier.value;
}

export function formatIdentifier(identifier: Identifier): IdentifierLabel | undefined {
	const value = nonblank(identifier.value);
	if (!value) return undefined;
	return {
		system: systemLabel(nonblank(identifier.system)),
		value,
		type: displayOf(identifier.type)
	};
}

/**
 * The age at `at` of someone born on `birthDate`, in the NHS Common User
 * Interface bands (Lily ageParts), in words. Undefined for a partial or
 * missing birth date: an age is never guessed.
 */
export function formatAge(
	birthDate: string | undefined,
	t: Translate,
	at: Date = new Date()
): string | undefined {
	if (birthDate?.length !== 10) return undefined;
	const birth = calendarDate(birthDate);
	if (!birth) return undefined;
	// Compare date-only birthDate on whole calendar days so newborns never show
	// fabricated hour/minute precision and timezone offsets do not shift "today".
	const today = new Date(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()));
	if (today < birth) return undefined;
	const days = Math.floor((today.getTime() - birth.getTime()) / 86_400_000);
	if (days < 2) return t('format.age.days', { count: days });
	try {
		const parts = ageParts(birth, today);
		if (!parts.length) return undefined;
		return parts.map((p) => t(`format.age.${p.unit}`, { count: p.value })).join(' ');
	} catch {
		return undefined;
	}
}

export interface DosageSummary {
	text?: string;
	route?: string;
	frequency?: string;
	/** The dose per administration ("1 tablet", "500 mg"): not the product's strength. */
	dose?: string;
	/** True when some part of a dosage is not in these words. */
	partial?: true;
}

const TIME_UNITS = new Set(['s', 'min', 'h', 'd', 'wk', 'mo', 'a']);

/** One dosage in words; `partial` when it says something those words do not. */
interface WordedDosage extends Omit<DosageSummary, 'partial'> {
	partial: boolean;
}

/** Keys that add nothing a person needs to read. */
const QUIET = ['id', 'sequence', 'extension'];
const DOSAGE_KEYS = [
	...QUIET,
	'text',
	'patientInstruction',
	'additionalInstruction',
	'site',
	'method',
	'route',
	'doseAndRate',
	'timing',
	'asNeededBoolean',
	'asNeededCodeableConcept'
];

/** True when `value` has something under a key outside `known`. */
const saysMore = (value: object, known: string[]) =>
	Object.keys(value).some((key) => !key.startsWith('_') && !known.includes(key));

/** Its text when supplied; otherwise the structured parts in words. Never another dosage's. */
function wordDosage(d: Dosage, locale: string, t: Translate): WordedDosage | undefined {
	const instruction = nonblank(d.patientInstruction);
	const text = nonblank(d.text);
	if (text)
		return {
			text: instruction && instruction !== text ? `${text}, ${instruction}` : text,
			partial: false
		};
	let partial = saysMore(d, DOSAGE_KEYS);
	// A part that is there but yields no words is one that cannot be shown.
	const say = (node: unknown, words: string | undefined): string | undefined => {
		if (node !== undefined && !words) partial = true;
		return words;
	};

	const amounts: unknown = d.doseAndRate;
	const list = Array.isArray(amounts) ? amounts.filter(isRecord) : [];
	if (amounts !== undefined && (!Array.isArray(amounts) || list.length > 1)) partial = true;
	const amount = list[0] as NonNullable<Dosage['doseAndRate']>[number] | undefined;
	if (amount && saysMore(amount, [...QUIET, 'type', 'doseQuantity', 'doseRange'])) partial = true;
	const dose = amount?.doseQuantity
		? say(amount.doseQuantity, formatQuantityValue(amount.doseQuantity, locale))
		: say(amount?.doseRange, formatRange(amount?.doseRange, locale, t));

	const timing = d.timing;
	const repeat = timing?.repeat;
	if (timing && saysMore(timing, [...QUIET, 'code', 'repeat'])) partial = true;
	if (repeat && saysMore(repeat, [...QUIET, 'frequency', 'period', 'periodUnit', 'when']))
		partial = true;
	const code = say(timing?.code, displayOf(timing?.code));
	let every: string | undefined;
	// A timing code already says how often.
	if (
		!code &&
		(repeat?.frequency !== undefined ||
			repeat?.period !== undefined ||
			repeat?.periodUnit !== undefined)
	) {
		const periodUnit = nonblank(repeat.periodUnit);
		// FHIR: with no frequency stated, the event occurs once per period.
		const times: unknown = repeat.frequency === undefined ? 1 : repeat.frequency;
		if (
			typeof times === 'number' &&
			typeof repeat.period === 'number' &&
			times &&
			repeat.period &&
			periodUnit
		) {
			const periodLabel = TIME_UNITS.has(periodUnit)
				? t(`format.timeUnit.${periodUnit}`, { count: repeat.period })
				: `${repeat.period} ${periodUnit}`;
			every = t('format.frequency', { frequency: times, periodLabel });
		} else partial = true;
	}
	const when = say(
		repeat?.when,
		Array.isArray(repeat?.when)
			? repeat.when.map(nonblank).filter(Boolean).join(', ') || undefined
			: undefined
	);
	const reason = say(d.asNeededCodeableConcept, displayOf(d.asNeededCodeableConcept));
	const asNeeded = reason
		? `${t('format.asNeeded')} (${reason})`
		: d.asNeededBoolean
			? t('format.asNeeded')
			: undefined;
	const frequency = [code ?? every, when, asNeeded].filter(Boolean).join(', ') || undefined;

	const route = say(d.route, displayOf(d.route));
	const additional: unknown = d.additionalInstruction;
	if (additional !== undefined && !Array.isArray(additional)) partial = true;
	const extra = [
		say(d.site, displayOf(d.site)),
		say(d.method, displayOf(d.method)),
		...(Array.isArray(additional) ? additional : []).map((a) => say(a, displayOf(a))),
		instruction
	]
		.filter(Boolean)
		.join(', ');
	if (!dose && !route && !frequency && !extra && !partial) return undefined;
	return { dose, route, frequency, text: extra || undefined, partial };
}

/**
 * Each dosage worded on its own, in order (spec F-VIEW-4). One whole dosage
 * keeps its parts; several, or one that cannot be worded in full, are one text.
 */
export function summariseDosage(
	dosage: Dosage[] | undefined,
	locale: string,
	t: Translate
): DosageSummary {
	if (!Array.isArray(dosage)) return {};
	const worded = dosage
		.filter(isRecord)
		.map((d) => wordDosage(d as Dosage, locale, t))
		.filter((w): w is WordedDosage => !!w);
	if (worded.length === 1 && !worded[0].partial) {
		const { text, route, frequency, dose } = worded[0];
		return { text, route, frequency, dose };
	}
	const lines = worded.map((w) =>
		[w.dose, w.route, w.frequency, w.text, w.partial && t('values.dosageIncomplete')]
			.filter(Boolean)
			.join(', ')
	);
	if (!lines.length) return {};
	const text = lines.join('; ');
	return worded.some((w) => w.partial) ? { text, partial: true } : { text };
}
