// The cases every reader must agree on (spec/fixtures, at the repository root).
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import EntryList from '../components/sections/EntryList.svelte';
import PatientBanner from '../components/PatientBanner.svelte';
import { documentSummary, patientSummary } from './summary.ts';
import { recordDecimals } from './decimals.ts';
import { parseText } from './parse.ts';
import { buildDocument, DocumentError } from './composition.ts';
import { observationText, sectionModels } from './models.ts';
import { summariseDosage } from './format.ts';
import type { Dosage } from 'fhir/r4';
import { setupI18n } from '../i18n.ts';
import { checkIps, listingOf } from '../service/service.ts';
import { context } from '../test-helpers.ts';

interface Case {
	name: string;
	bundle: Record<string, unknown>;
	patient: string | null;
	listed: string | null;
	alerts?: string[];
	planOfCare?: string[];
	authors?: string[];
	identifierLabels?: string[];
	medications?: string[];
	results?: string[];
	resultsEnUS?: string[];
	resultsPatientAsserted?: boolean[];
	timingEnUS?: string[][];
	periodsEnUS?: string[];
	consentEnUS?: string;
	unresolvedResults?: number;
	documentStatus?: string;
	notToBeDone?: Record<string, boolean[]>;
	resultNames?: string[];
	resultRanges?: string[];
	dosageLines?: string[][];
	dosageIncomplete?: boolean[];
	activities?: string[];
	reactionSubstances?: string;
	unresolvedSafety?: Record<string, number>;
	otherSafetyEntries?: string[];
	resultText?: string[];
	devices?: string[];
	allergies?: {
		state: string;
		entries: (string | null)[];
		alert?: (string | null)[];
		patientAsserted?: boolean[];
	};
}

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const FILE = join(import.meta.dirname, '../../../../spec/fixtures/readers.json');
const RAW = readFileSync(FILE, 'utf8');
const PARSED = JSON.parse(RAW) as {
	cases: Case[];
	jsonChecks: { name: string; text: string; accepted: boolean }[];
	subjectChecks: { reference: string; accepted: boolean }[];
};
recordDecimals(PARSED, RAW);
const { cases, subjectChecks, jsonChecks } = PARSED;

it.each(jsonChecks)('checks JSON input boundaries for $name', ({ text, accepted }) => {
	for (const hint of [{}, { filename: 'summary.json' }]) {
		if (accepted) expect(parseText(text, hint).rawJson).toBe(text);
		else
			expect(() => parseText(text, hint)).toThrowError(
				expect.objectContaining({ key: 'invalidJson' })
			);
	}
});

it.each(subjectChecks)('checks Unicode whitespace in $reference', ({ reference, accepted }) => {
	const composition = {
		resourceType: 'Composition',
		type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
		subject: { reference }
	};
	expect(
		checkIps({ resourceType: 'Bundle', type: 'document', entry: [{ resource: composition }] })
	).toBe(accepted ? undefined : 'no_subject');
});

describe.each(cases)('$name', (item) => {
	const { bundle, patient, listed, allergies } = item;
	it('opens for the patient meant, or not at all', () => {
		if (patient === null) expect(() => buildDocument(bundle)).toThrow(DocumentError);
		else expect(buildDocument(bundle).patient?.name?.[0]?.family).toBe(patient);
	});

	it('is listed under that name only', () => {
		expect(listingOf('id', bundle).patient).toBe(listed ?? undefined);
	});

	if (item.authors)
		it('uses the resolved author before falling back to the display', () => {
			expect(documentSummary(buildDocument(bundle), context()).authors).toEqual(item.authors);
		});

	if (item.identifierLabels)
		it('labels identifiers by type and then system', () => {
			const { identifiers } = patientSummary(buildDocument(bundle), context());
			expect(identifiers.map((id) => id.type ?? id.system)).toEqual(item.identifierLabels);
		});

	for (const key of ['medications', 'devices', 'alerts', 'planOfCare'] as const) {
		if (item[key])
			it('reads the ' + key + ' section', () => {
				const doc = buildDocument(bundle);
				const section = doc.sections.find((s) => s.key === key)!;
				expect(section.state).toBe('known');
				expect(sectionModels(section, doc, context()).map((m) => m.title)).toEqual(item[key]);
			});
	}

	if (item.consentEnUS)
		it('retains the consent decision and each nested exception in order', () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'advanceDirectives')!;
			const [row] = sectionModels(section, doc, context());
			expect(row.fields.find((f) => f.key === 'description')?.value).toBe(item.consentEnUS);
		});

	if (item.periodsEnUS)
		it('keeps the supplied medication, procedure and device period bounds', () => {
			const doc = buildDocument(bundle);
			const rows = doc.sections.flatMap((s) => sectionModels(s, doc, context()));
			expect(
				rows.flatMap((row) =>
					row.fields
						.filter((f) => ['effective', 'performed', 'timing'].includes(f.key))
						.map((f) => f.value.replace(/[⁦-⁩]/g, ''))
				)
			).toEqual(item.periodsEnUS);
		});

	if (item.timingEnUS)
		it('keeps the onset and end of each condition and the onset of each allergy', () => {
			const doc = buildDocument(bundle);
			const rows = doc.sections
				.filter((s) => s.key === 'problems' || s.key === 'allergies')
				.flatMap((s) => sectionModels(s, doc, context()));
			expect(
				rows.map((row) =>
					row.fields
						.filter((f) => f.key === 'onset' || f.key === 'abatement')
						.map((f) => f.value.replace(/[⁦-⁩]/g, '').replaceAll('\xa0', ' '))
				)
			).toEqual(item.timingEnUS);
			for (const section of doc.sections.filter(
				(s) => s.key === 'problems' || s.key === 'allergies'
			)) {
				const { container } = render(EntryList, { section, doc, title: section.key! });
				const words = container.textContent?.replace(/[⁦-⁩]/g, '').replaceAll('\xa0', ' ');
				if (section.key === 'problems') {
					expect(words).toContain('Onset: 3 years');
					expect(words).toContain('Resolved: 6 years');
				} else {
					expect(words).toContain('Onset: At least 2 years');
				}
			}
		});

	if (item.results)
		it('keeps the conclusion and direct, inline and linked results once each', () => {
			const doc = buildDocument(bundle);
			const ctx = context();
			const section = doc.sections.find((s) => s.key === 'results')!;
			const reports = sectionModels(section, doc, ctx).filter((m) => m.kind === 'report');
			expect(reports).toHaveLength(1);
			const [report] = reports;
			const values = report.results.map((r) => r.title + ': ' + observationText(r));
			if (report.conclusion) values.unshift(report.conclusion);
			expect(values.join('; ')).toEqual((item.resultsEnUS ?? item.results)?.join('; '));
			expect(section.unresolved).toHaveLength(item.unresolvedResults ?? 0);
			if (item.resultsPatientAsserted) {
				const stated = ctx.t('values.patientStated');
				const flags: boolean[] = [];
				if (report.conclusion) flags.push(report.sourceLabel === stated);
				const collect = (obs: (typeof report.results)[number]) => {
					flags.push(obs.sourceLabel === stated);
					for (const child of obs.components) if (child.resource !== obs.resource) collect(child);
				};
				for (const r of report.results) collect(r);
				expect(report.sourceLabel).toBeUndefined();
				expect(flags).toEqual(item.resultsPatientAsserted);
			}
		});

	if (item.documentStatus)
		it('says the status of the document', () => {
			const ctx = context();
			expect(documentSummary(buildDocument(bundle), ctx).statusLabel).toBe(
				ctx.t(`status.${item.documentStatus}`)
			);
		});

	if (item.notToBeDone)
		it('says in words what must not be given or done', () => {
			const doc = buildDocument(bundle);
			for (const [key, flags] of Object.entries(item.notToBeDone!)) {
				const section = doc.sections.find((s) => s.key === key)!;
				const rows = sectionModels(section, doc, context());
				expect(rows.map((row) => row.notToBeDone !== undefined)).toEqual(flags);
				const { container, unmount } = render(EntryList, { section, doc, title: key });
				for (const row of rows)
					if (row.notToBeDone) expect(container.textContent).toContain(row.notToBeDone);
				unmount();
			}
		});

	if (item.resultNames || item.resultRanges)
		it('names every linked result and keeps each reference range', () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'results')!;
			const reports = sectionModels(section, doc, context()).filter((m) => m.kind === 'report');
			if (item.resultNames)
				expect(reports[0].results.map((r) => r.title)).toEqual(item.resultNames);
			const { container } = render(EntryList, { section, doc, title: 'results' });
			const words = container.textContent
				?.replace(/[\u{2066}-\u{2069}]/gu, '')
				.replaceAll('\xa0', ' ');
			for (const range of item.resultRanges ?? [])
				expect(words).toContain(range.replaceAll('\xa0', ' '));
		});

	if (item.dosageLines)
		it('words each dosage on its own, saying when part is not shown', () => {
			const doc = buildDocument(bundle);
			const ctx = context();
			const section = doc.sections.find((s) => s.key === 'medications')!;
			const unshown = ctx.t('values.dosageIncomplete');
			const worded = sectionModels(section, doc, ctx).map((row) => {
				const resource = row.resource as { dosage?: Dosage[]; dosageInstruction?: Dosage[] };
				return summariseDosage(resource.dosage ?? resource.dosageInstruction, 'en-US', ctx.t);
			});
			expect(
				worded.map((w) =>
					[w.dose, w.route, w.frequency, w.text]
						.filter(Boolean)
						.join(', ')
						.replace(/[\u{2066}-\u{2069}]/gu, '')
						.replaceAll('\xa0', ' ')
						.replaceAll(`, ${unshown}`, '')
				)
			).toEqual(item.dosageLines!.map((lines) => lines.join('; ')));
			expect(worded.map((w) => w.partial === true)).toEqual(item.dosageIncomplete);
		});

	const plain = (words: string | undefined) =>
		words?.replace(/[\u{2066}-\u{2069}]/gu, '').replaceAll('\xa0', ' ');

	if (item.activities)
		it("names a care plan's activities", () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'planOfCare')!;
			expect(
				sectionModels(section, doc, context()).map((row) =>
					plain(row.fields.find((f) => f.key === 'activities')?.value)
				)
			).toEqual(item.activities);
		});

	if (item.reactionSubstances)
		it("shows a reaction's substance beside the allergy's own name", () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'allergies')!;
			const { container } = render(EntryList, { section, doc, title: 'allergies' });
			expect(plain(container.textContent ?? undefined)).toContain(item.reactionSubstances);
		});

	if (item.unresolvedSafety || item.otherSafetyEntries)
		it('says what the alerts and allergies may be missing', () => {
			const doc = buildDocument(bundle);
			for (const [key, count] of Object.entries(item.unresolvedSafety ?? {}))
				expect(doc.sections.find((s) => s.key === key)!.unresolved).toHaveLength(count);
			const { container } = render(PatientBanner, { doc });
			const words = plain(container.querySelector('.patient-danger')?.textContent ?? undefined);
			for (const title of item.otherSafetyEntries ?? []) expect(words).toContain(title);
		});

	if (item.resultText)
		it('names a component with no value and words a code-only interpretation', () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'results')!;
			const { container } = render(EntryList, { section, doc, title: 'results' });
			const words = plain(container.textContent ?? undefined);
			for (const text of item.resultText!) expect(words).toContain(text);
		});

	it.runIf(allergies)('reads the allergies section the same way', () => {
		const doc = buildDocument(bundle);
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(section.state).toBe(allergies!.state);
		const ctx = context();
		const substance = (name: string | null) => name ?? ctx.t('values.notStated');
		const rows = sectionModels(section, doc, ctx);
		expect(rows.map((m) => m.title)).toEqual(allergies!.entries.map(substance));
		if (allergies!.patientAsserted) {
			expect(rows.map((m) => m.sourceLabel === ctx.t('values.patientStated'))).toEqual(
				allergies!.patientAsserted
			);
		}
		if (allergies!.alert) {
			const { container, unmount } = render(PatientBanner, { doc });
			const alertItems = [
				...container.querySelectorAll(
					'.patient-danger [data-criticality="high"] .allergy-record-list-item-substance'
				)
			];
			expect(alertItems.map((el) => el.textContent?.trim())).toEqual(
				allergies!.alert.map(substance)
			);
			if (allergies!.patientAsserted) {
				expect(
					alertItems.map((el) =>
						el
							.closest('[data-criticality="high"]')
							?.textContent?.includes(ctx.t('values.patientStated'))
					)
				).toEqual(allergies!.patientAsserted);
			}
			unmount();
		}
	});
});
