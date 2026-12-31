// Build an IpsDocument from parsed data: validate the Bundle, locate the
// Composition and Patient, map sections through the registry, classify each
// section's state, and collect the structural checks of spec §6.2.
import type { Bundle, Composition, CompositionSection, FhirResource, Patient } from 'fhir/r4';
import { absentKindOfResource, stateFromEmptyReason } from './absent.ts';
import { indexBundle, trimReference } from './bundle.ts';
import { recordDecimals, stringifyWritten } from './decimals.ts';
import { codeOf, codingsOf } from './format.ts';
import { REQUIRED_SECTIONS, sectionByCode } from './sections.ts';
import type {
	Check,
	IpsDocument,
	IpsSection,
	ResolvedEntry,
	SectionKey,
	SectionState
} from './types.ts';

export const IPS_CANONICAL = 'http://hl7.org/fhir/uv/ips';
export const IPS_DOCUMENT_TYPE = '60591-5';

/** Thrown when the input cannot be shown at all; carries the error checks. */
export class DocumentError extends Error {
	checks: Check[];
	constructor(checks: Check[]) {
		super(checks.map((c) => c.key).join(', '));
		this.name = 'DocumentError';
		this.checks = checks;
	}
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The IPS IG version a set of profile URLs names, e.g. "…/Composition-uv-ips|2.0.1" → "2.0.1". */
export function ipsVersionFromProfiles(profiles: string[]): {
	declaresIps: boolean;
	version?: string;
} {
	let declaresIps = false;
	let version: string | undefined;
	for (const profile of profiles) {
		if (!profile.startsWith(`${IPS_CANONICAL}/`)) continue;
		declaresIps = true;
		const bar = profile.indexOf('|');
		if (bar > -1 && !version) version = profile.slice(bar + 1);
	}
	return { declaresIps, version };
}

function sectionCodeInfo(section: CompositionSection): { code: string; isLoincOrBare: boolean } {
	const codings = codingsOf(section.code);
	const loincs = codings.filter((c) => c.system === 'http://loinc.org' && c.code);
	// The first the registry knows: another LOINC code before it must not hide the section.
	const loinc = loincs.find((c) => sectionByCode(c.code)) ?? loincs[0];
	if (loinc?.code) return { code: loinc.code, isLoincOrBare: true };
	const bare = codings.find((c) => !c.system && c.code);
	if (bare?.code) return { code: bare.code, isLoincOrBare: true };
	const any = codings.find((c) => c.code);
	return { code: any?.code ?? '', isLoincOrBare: false };
}

function slug(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

// Tolerate stray nulls only in the repeating fields the reader consumes.
// Never change the input used for saving/export, or shift paired primitive extensions.
const repeated = new Set([
	'entry',
	'section',
	'coding',
	'name',
	'given',
	'prefix',
	'suffix',
	'address',
	'line',
	'contact',
	'relationship',
	'extension',
	'event',
	'code',
	'deviceName',
	'telecom',
	'identifier',
	'author',
	'attester',
	'reaction',
	'manifestation',
	'category',
	'dosage',
	'dosageInstruction',
	'ingredient',
	'doseAndRate',
	'component',
	'interpretation',
	'referenceRange',
	'hasMember',
	'result',
	'contained',
	'security',
	'profile',
	'performer',
	'activity',
	'recommendation',
	'vaccineCode',
	'conclusionCode',
	'protocolApplied',
	'note',
	'bodySite',
	'reasonCode',
	'targetDisease',
	'contraindicatedVaccineCode',
	'additionalInstruction',
	'condition'
]);

function* listsWithNulls(root: object) {
	const waiting: object[] = [root];
	while (waiting.length > 0) {
		const holder = waiting.pop() as Record<string, unknown>;
		for (const [key, value] of Object.entries(holder)) {
			if (typeof value !== 'object' || value === null) continue;
			if (
				!(holder === root && key === 'entry') &&
				repeated.has(key) &&
				Array.isArray(value) &&
				value.includes(null) &&
				!holder[`_${key}`]
			)
				yield { holder, key, value };
			waiting.push(value);
		}
	}
}

function readableBundle(source: Bundle): Bundle {
	if (listsWithNulls(source).next().done) return source;
	const raw = stringifyWritten(source);
	const copy = JSON.parse(raw) as Bundle;
	recordDecimals(copy, raw);
	for (const { holder, key, value } of listsWithNulls(copy))
		holder[key] = value.filter((item) => item !== null);
	return copy;
}

/** Check report and panel links once per resource, including cyclic panels. */
function missingResults(entries: ResolvedEntry[], resolve: IpsDocument['resolve']): string[] {
	const pending = entries.flatMap((entry) => (entry.resource ? [entry.resource] : []));
	const seen = new Set<FhirResource>();
	const missing: string[] = [];
	while (pending.length) {
		const node = pending.pop()!;
		if (seen.has(node)) continue;
		seen.add(node);
		const refs =
			node.resourceType === 'DiagnosticReport'
				? node.result
				: node.resourceType === 'Observation'
					? node.hasMember
					: undefined;
		if (!Array.isArray(refs)) continue;
		for (const ref of refs) {
			const target = resolve(ref?.reference, undefined, node);
			if (target?.resourceType === 'Observation') pending.push(target);
			else missing.push(ref?.reference ?? ref?.display ?? '');
		}
	}
	return missing;
}

/**
 * Turn parsed JSON or YAML into an IpsDocument. Throws DocumentError when the
 * input is not something the viewer can render (not a document Bundle, no
 * Composition first, no resolvable subject).
 */
export function buildDocument(data: unknown): IpsDocument {
	const errors: Check[] = [];
	if (!isObject(data) || data.resourceType !== 'Bundle') {
		const found = isObject(data) && typeof data.resourceType === 'string' ? data.resourceType : '';
		throw new DocumentError([
			{ severity: 'error', key: found ? 'notBundle' : 'notFhir', values: { found } }
		]);
	}
	const source = data as unknown as Bundle;
	if (source.type !== 'document')
		errors.push({
			severity: 'error',
			key: 'notDocument',
			values: { found: String(source.type ?? '') }
		});

	const first = Array.isArray(source.entry) ? source.entry[0]?.resource : undefined;
	if (!first || first.resourceType !== 'Composition') {
		errors.push({
			severity: 'error',
			key: 'firstNotComposition',
			values: { found: first?.resourceType ?? '' }
		});
		throw new DocumentError(errors);
	}
	const bundle = readableBundle(source);
	const entries = bundle.entry!;
	const composition = entries[0].resource as Composition;
	const compositionFullUrl =
		typeof entries[0]?.fullUrl === 'string' ? entries[0].fullUrl : undefined;
	const index = indexBundle(bundle);
	const resolve = (
		reference: string | undefined,
		fromFullUrl?: string,
		fromResource?: FhirResource
	): FhirResource | undefined =>
		index.resolve(
			reference,
			fromFullUrl ?? (fromResource ? index.fullUrlOf(fromResource) : compositionFullUrl),
			fromResource
		)?.resource;

	const subject = resolve(composition.subject?.reference, compositionFullUrl, composition);
	if (!composition.subject?.reference) errors.push({ severity: 'error', key: 'noSubject' });
	else if (!subject || subject.resourceType !== 'Patient')
		errors.push({
			severity: 'error',
			key: 'subjectUnresolved',
			values: { reference: composition.subject.reference }
		});
	if (errors.length > 0) throw new DocumentError(errors);
	const patient = subject as Patient;

	const checks: Check[] = [];
	const profiles = [
		...(bundle.meta?.profile ?? []),
		...(composition.meta?.profile ?? []),
		...(patient.meta?.profile ?? [])
	].filter((p): p is string => typeof p === 'string');
	const { declaresIps, version } = ipsVersionFromProfiles(profiles);
	if (!declaresIps) checks.push({ severity: 'info', key: 'noIpsProfile' });
	else if (version && !/^(1\.[01]\.\d+|2\.0\.\d+)$/.test(version))
		checks.push({ severity: 'info', key: 'unknownVersion', values: { version } });
	const docType = codeOf(composition.type, 'http://loinc.org');
	if (docType && docType !== IPS_DOCUMENT_TYPE)
		checks.push({ severity: 'info', key: 'notPatientSummaryType', values: { code: docType } });

	const usedIds = new Set<string>();
	const sections: IpsSection[] = [];
	const rawSections = Array.isArray(composition.section) ? composition.section : [];

	for (const section of rawSections) {
		if (!section || typeof section !== 'object') continue;
		const { code, isLoincOrBare } = sectionCodeInfo(section);
		const definition = isLoincOrBare ? sectionByCode(code) : undefined;
		const key: SectionKey = definition?.key ?? 'generic';
		if (!definition)
			checks.push({
				severity: 'info',
				key: 'unknownSection',
				values: { code: code || '—', title: section.title ?? '' },
				section: key
			});
		let id = `section-${definition ? slug(definition.key) : `loinc-${slug(code || 'unknown')}`}`;
		while (usedIds.has(id)) id = `${id}-x`;
		usedIds.add(id);

		const resolved: ResolvedEntry[] = [];
		const absent: ResolvedEntry[] = [];
		const unresolved: string[] = [];
		const absentKinds = new Set<string>();
		for (const ref of Array.isArray(section.entry) ? section.entry : []) {
			const reference = ref?.reference;
			// With the Composition, so that `#id` finds what it contains.
			const hit = index.resolve(reference, compositionFullUrl, composition);
			if (!reference || !hit) {
				unresolved.push(reference ?? ref?.display ?? '');
				continue;
			}
			// A contained resource has no fullUrl of its own.
			const fullUrl = trimReference(reference).startsWith('#') ? undefined : hit.fullUrl;
			const entry: ResolvedEntry = { reference, resource: hit.resource, fullUrl };
			const kind = absentKindOfResource(hit.resource, (r) => resolve(r, hit.fullUrl, hit.resource));
			if (kind) {
				absent.push(entry);
				absentKinds.add(kind);
			} else resolved.push(entry);
		}
		for (const missing of missingResults(resolved, resolve)) unresolved.push(missing);
		for (const reference of unresolved)
			checks.push({
				severity: 'warning',
				key: 'unresolvedReference',
				values: { reference },
				section: id
			});

		const hasNarrative = typeof section.text?.div === 'string' && section.text.div.trim() !== '';
		// A section whose IG definition takes no entries (Patient story, or a code
		// this registry does not know) carries its content in the narrative.
		const narrativeIsContent = !definition || definition.resourceTypes.length === 0;
		let state: SectionState;
		let narrativeOnly = false;
		if (resolved.length > 0) state = 'known';
		else if (unresolved.length > 0) state = 'unavailable';
		else if (absentKinds.has('none-known')) state = 'none-known';
		else if (absentKinds.has('not-recorded')) state = 'not-recorded';
		else if (section.emptyReason)
			state = stateFromEmptyReason(section.emptyReason) ?? 'unavailable';
		else if (hasNarrative && narrativeIsContent) state = 'known';
		else {
			state = 'not-recorded';
			narrativeOnly = hasNarrative;
		}

		sections.push({
			key,
			id,
			code,
			level: definition?.level ?? 'unknown',
			documentTitle: typeof section.title === 'string' ? section.title : undefined,
			present: true,
			section,
			entries: resolved,
			absentEntries: absent,
			unresolved,
			state,
			narrativeOnly,
			emptyReason: section.emptyReason,
			narrative: hasNarrative ? section.text?.div : undefined
		});
	}

	for (const required of REQUIRED_SECTIONS) {
		if (sections.some((s) => s.key === required.key)) continue;
		checks.push({
			severity: 'warning',
			key: 'requiredSectionMissing',
			values: { code: required.code },
			section: required.key
		});
		sections.push({
			key: required.key,
			id: `section-${slug(required.key)}`,
			code: required.code,
			level: 'required',
			present: false,
			entries: [],
			absentEntries: [],
			unresolved: [],
			state: 'omitted',
			narrativeOnly: false
		});
	}

	return {
		bundle,
		composition,
		patient,
		sections,
		checks,
		version,
		declaresIps,
		language: composition.language ?? bundle.language,
		resolve
	};
}
