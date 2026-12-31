// Code audit of 2026-12-31 (docs/audits/2026-12-31.md): findings 01-04, 09-12, 33 and 34.
// All data is fictional.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { exportPdf, type PdfDeps } from './pdf.ts';
import { exportMarkdown } from './markdown.ts';
import { buildDocument } from '../fhir/composition.ts';
import { dangerContent, sectionModels } from '../fhir/models.ts';
import { narrativeToText } from '../fhir/narrative.ts';
import { editEntry, type EditableEntry } from '../fhir/entry-edit.ts';
import { context, exampleJson } from '../test-helpers.ts';
import type { IpsDocument } from '../fhir/types.ts';

const FONTS = join(import.meta.dirname, '..', '..', '..', 'static', 'fonts');
const NOW = new Date('2026-12-31T12:00:00Z');
const ctx = context('en-US');
const LOINC = 'http://loinc.org';

async function deps(): Promise<PdfDeps> {
	const module = await import('pdfmake/build/pdfmake.js');
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	return { pdfMake, loadFont: async (file) => readFileSync(join(FONTS, file)).toString('base64') };
}

async function pdfText(doc: IpsDocument): Promise<string> {
	const { bytes } = await exportPdf(doc, ctx, { title: 'x.pdf', now: NOW }, await deps());
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
	let text = '';
	for (let i = 1; i <= pdf.numPages; i++) {
		const content = await (await pdf.getPage(i)).getTextContent();
		text += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
	}
	return text.replace(/\s+/g, ' ');
}

const markdown = (doc: IpsDocument) => exportMarkdown(doc, ctx, { now: NOW });
const row = (doc: IpsDocument, words: string) =>
	markdown(doc)
		.split('\n')
		.find((line) => line.includes(words)) ?? '';

interface Part {
	code?: string | string[];
	title?: string;
	entries: { resourceType: string; id: string; [key: string]: unknown }[];
}

/** A fictional document: one Composition section per part, plus unlisted resources. */
function docOf(parts: Part[], extra: object[] = [], patient: object = {}) {
	const composition = {
		resourceType: 'Composition',
		id: 'c',
		status: 'final',
		subject: { reference: 'Patient/p' },
		section: parts.map((p) => ({
			title: p.title,
			code: { coding: [p.code ?? '10157-6'].flat().map((code) => ({ system: LOINC, code })) },
			entry: p.entries.map((r) => ({ reference: `${r.resourceType}/${r.id}` }))
		}))
	};
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			composition,
			{ resourceType: 'Patient', id: 'p', ...patient },
			...parts.flatMap((p) => p.entries),
			...extra
		].map((resource) => ({ resource }))
	});
}

const allergy = (id: string, name: string, more: object = {}) => ({
	resourceType: 'AllergyIntolerance',
	id,
	code: { text: name },
	...more
});

describe('01 the section title the author wrote', () => {
	const doc = docOf([
		{
			title: 'Family history',
			entries: [{ resourceType: 'Condition', id: 'b', code: { text: 'Test breast cancer' } }]
		},
		{ code: '48765-2', title: 'Ruled-out allergies', entries: [allergy('a', 'Test dust')] }
	]);
	it('is in the Markdown headings', () => {
		expect(markdown(doc)).toMatch(/^## Other section .*Family history/m);
		expect(markdown(doc)).toMatch(/^## Allergies.*Ruled-out allergies/m);
	});
	it('is in the PDF, in and out of the danger box', async () => {
		const text = await pdfText(doc);
		expect(text).toContain('Family history');
		expect(text).toContain('Ruled-out allergies');
	});
});

describe('02 do not perform', () => {
	const doc = docOf([
		{
			code: '18776-5',
			entries: [
				{
					resourceType: 'ServiceRequest',
					id: 's',
					status: 'active',
					doNotPerform: true,
					code: { text: 'Test transfusion' }
				}
			]
		},
		{
			code: '10160-0',
			entries: [
				{
					resourceType: 'MedicationRequest',
					id: 'm',
					status: 'active',
					doNotPerform: true,
					medicationCodeableConcept: { text: 'Test forbidden drug' }
				},
				...Array.from({ length: 150 }, (_, i) => ({
					resourceType: 'MedicationStatement',
					id: `old${i}`,
					status: 'completed',
					medicationCodeableConcept: { text: `Old test drug ${i}` }
				}))
			]
		}
	]);
	it('is said in Markdown', () => {
		expect(row(doc, 'Test transfusion')).toContain('Do not do');
		expect(row(doc, 'Test forbidden drug')).toContain('Do not give');
	});
	it('is never a current medicine', () => {
		const section = doc.sections.find((s) => s.key === 'medications')!;
		expect(sectionModels(section, doc, ctx)[0]).toMatchObject({ current: false });
	});
	it('is said in the PDF, and never trimmed away', async () => {
		const text = await pdfText(doc);
		expect(text).toMatch(/Test transfusion.{0,20}Do not do/);
		expect(text).toMatch(/Test forbidden drug.{0,20}Do not give/);
		expect(text).toContain('more not shown');
	}, 120_000);
	it('words each care plan activity with its status and refusal', () => {
		const plan = docOf(
			[
				{
					code: '18776-5',
					entries: [
						{
							resourceType: 'CarePlan',
							id: 'cp',
							status: 'active',
							title: 'Test plan',
							activity: [
								{ detail: { code: { text: 'Test physiotherapy' }, status: 'cancelled' } },
								{
									detail: {
										code: { text: 'Test running' },
										status: 'scheduled',
										doNotPerform: true
									}
								},
								{ reference: { reference: 'ServiceRequest/linked' } },
								{ reference: { reference: 'ServiceRequest/nowhere' } }
							]
						}
					]
				}
			],
			[
				{
					resourceType: 'ServiceRequest',
					id: 'linked',
					status: 'revoked',
					doNotPerform: true,
					code: { text: 'Test linked scan' }
				}
			]
		);
		const line = row(plan, 'Test plan');
		expect(line).toContain('Test physiotherapy (Cancelled)');
		expect(line).toContain('Do not do: Test running (Scheduled)');
		expect(line).toContain('Do not do: Test linked scan (Revoked)');
		expect(line).toContain('Activities that could not be shown: 1');
	});
});

describe('03 a voided panel', () => {
	const panel = (status: string) => ({
		resourceType: 'Observation',
		id: 'o',
		status,
		code: { text: 'Test panel' },
		dataAbsentReason: {
			coding: [
				{
					system: 'http://terminology.hl7.org/CodeSystem/data-absent-reason',
					code: 'not-performed'
				}
			]
		},
		component: [{ code: { text: 'Test part' }, valueQuantity: { value: 210, unit: 'mm[Hg]' } }]
	});
	const doc = docOf([{ code: '8716-3', entries: [panel('entered-in-error')] }]);
	it('keeps its mark in Markdown', () => {
		expect(row(doc, 'Test panel')).toContain('Entered in error');
	});
	it('keeps its mark in the PDF', async () => {
		expect(await pdfText(doc)).toMatch(/Test panel.{0,40}Entered in error/);
	});
	it.each([
		['preliminary', 'Preliminary'],
		['cancelled', 'Cancelled']
	])('never lets a reason replace the status %s', (status, word) => {
		const changed = docOf([{ code: '8716-3', entries: [panel(status)] }]);
		expect(row(changed, 'Test panel')).toContain(word);
	});
});

describe('04 and RR-6 dosages', () => {
	const medicine = (dosage: object[]) =>
		docOf([
			{
				code: '10160-0',
				entries: [
					{
						resourceType: 'MedicationStatement',
						id: 'm',
						status: 'active',
						medicationCodeableConcept: { text: 'Test drug' },
						dosage
					}
				]
			}
		]);
	it('are worded separately, in order', () => {
		const line = row(
			medicine([
				{
					doseAndRate: [{ doseQuantity: { value: 10, unit: 'mg' } }],
					route: { text: 'oral' },
					timing: { repeat: { when: ['MORN'] } }
				},
				{ text: 'Inject 4 units under the skin at bedtime' }
			]),
			'Test drug'
		);
		const parts = line.split(';');
		expect(parts).toHaveLength(2);
		expect(parts[0]).toMatch(/10\s?mg.*oral.*MORN/);
		expect(parts[1]).toContain('Inject 4 units under the skin at bedtime');
		expect(parts[1]).not.toMatch(/oral|MORN/);
	});
	it('words the site, method and further instructions of its own dosage', () => {
		const line = row(
			medicine([
				{
					site: { text: 'left arm' },
					method: { text: 'injected' },
					additionalInstruction: [{ text: 'Rotate the site' }]
				}
			]),
			'Test drug'
		);
		expect(line).toContain('left arm, injected, Rotate the site');
		expect(line).not.toContain('part of this dosage is not shown');
	});
	it.each([
		[{ timing: { repeat: { frequency: 1, frequencyMax: 3, period: 1, periodUnit: 'd' } } }],
		[{ timing: { repeat: { frequency: 1, period: 1, periodUnit: 'd', dayOfWeek: ['mon'] } } }],
		[{ timing: { repeat: { timeOfDay: ['08:00:00'] } } }],
		[{ timing: { event: ['2026-12-01'] } }],
		[{ maxDosePerPeriod: { numerator: { value: 4 }, denominator: { value: 1 } } }],
		[{ doseAndRate: [{ rateQuantity: { value: 5, unit: 'mL/h' } }] }]
	])('say when part cannot be shown: %j', (dosage) => {
		expect(row(medicine([dosage]), 'Test drug')).toContain('part of this dosage is not shown');
	});
});

describe('09 the section code', () => {
	const doc = docOf([
		{
			code: ['99999-9', '48765-2'],
			entries: [allergy('a', 'Test penicillin', { criticality: 'high' })]
		}
	]);
	it('is the first LOINC code the registry knows', () => {
		expect(doc.sections[0].key).toBe('allergies');
		expect(doc.checks.filter((c) => c.section === 'allergies')).toEqual([]);
		expect(dangerContent(doc.sections[0], doc, ctx).active.map((m) => m.title)).toEqual([
			'Test penicillin'
		]);
	});
});

describe('10 a voided report in the PDF', () => {
	const observation = (id: string, name: string, date: string) => ({
		resourceType: 'Observation',
		id,
		status: 'final',
		code: { text: name },
		effectiveDateTime: date,
		valueQuantity: { value: 9.9, unit: 'mmol/L' }
	});
	const doc = docOf(
		[
			{
				code: '30954-2',
				entries: [
					{
						resourceType: 'DiagnosticReport',
						id: 'r',
						status: 'entered-in-error',
						code: { text: 'Wrong patient report' },
						effectiveDateTime: '2020-01-01',
						result: [{ reference: 'Observation/x' }]
					},
					observation('y', 'Unrelated test', '2024-01-01')
				]
			}
		],
		[observation('x', 'Voided test', '2026-05-01')]
	);
	it('is directly followed by its results, which carry its mark', async () => {
		const text = await pdfText(doc);
		const report = text.indexOf('Wrong patient report');
		const result = text.indexOf('Voided test');
		expect(report).toBeGreaterThan(-1);
		expect(result).toBeGreaterThan(report);
		expect(text.slice(report, result)).not.toContain('Unrelated test');
		expect(text.slice(result, result + 80)).toContain('Entered in error');
	});
});

describe('11 allergies and flags that are not active', () => {
	const status = (code: string) => ({
		coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code }]
	});
	const doc = docOf([
		{
			code: '48765-2',
			entries: [
				allergy('a', 'Test penicillin', {
					criticality: 'high',
					clinicalStatus: status('inactive')
				}),
				allergy('b', 'Test latex', { clinicalStatus: status('resolved') })
			]
		},
		{
			code: '104605-1',
			entries: [{ resourceType: 'Flag', id: 'f', status: 'inactive', code: { text: 'Old flag' } }]
		}
	]);
	it('are counted in the PDF', async () => {
		const text = await pdfText(doc);
		expect(text).toContain('Not active, not shown here: 2');
		expect(text).toContain('Not active, not shown here: 1');
	});
});

describe('12 a malformed coding', () => {
	const doc = () =>
		docOf([
			{ code: '48765-2', entries: [allergy('a', 'Test pollen')] },
			{
				code: '47519-4',
				entries: [{ resourceType: 'Procedure', id: 'x', code: { coding: { code: '1' } } }]
			}
		]);
	it('does not stop the document opening, and the entry is named', () => {
		const text = markdown(doc());
		expect(text).toContain('Test pollen');
		expect(text).toContain('Procedure record that could not be shown here');
	});
	it('says part of an entry is unread beside what can be read', () => {
		const changed = docOf([
			{
				code: '48765-2',
				entries: [
					allergy('a', 'Test pollen', {
						verificationStatus: { coding: { code: 'entered-in-error' } }
					})
				]
			}
		]);
		expect(row(changed, 'Test pollen')).toContain('Part of this entry could not be read');
	});
	it.each([[{ code: '1' }], ['text'], [7], [[null, 'x']]])(
		'never throws, wherever a coding is %j',
		async (bad) => {
			const broken = JSON.parse(
				JSON.stringify(exampleJson('bundle-ips-all-sections'), (key, value) =>
					key === 'coding' ? bad : value
				)
			);
			const document = buildDocument(broken);
			expect(markdown(document)).toContain('##');
			expect(await pdfText(document)).toContain('Not a medical device');
		},
		120_000
	);
});

describe('33 superscripts', () => {
	const div =
		'<div xmlns="http://www.w3.org/1999/xhtml">WBC 4 x 10<sup>9</sup>/L, 1<sup>st</sup></div>';
	it('are not flattened into the number', () => {
		expect(narrativeToText(div)).toBe('WBC 4 x 10^9/L, 1st');
	});
	it('are not flattened without a DOM either', () => {
		vi.stubGlobal('DOMParser', undefined);
		try {
			expect(narrativeToText(div)).toMatch(/10\s?\^\s?9/);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe('34 content that was dropped', () => {
	it('names sampled data', () => {
		const doc = docOf([
			{
				code: '8716-3',
				entries: [
					{
						resourceType: 'Observation',
						id: 'o',
						status: 'final',
						code: { text: 'Test trace' },
						valueSampledData: { origin: { value: 0 }, period: 1, dimensions: 1, data: '1 2' }
					}
				]
			}
		]);
		expect(row(doc, 'Test trace')).toContain('Sampled data that could not be shown here');
	});
	it('shows a procedure performed at an age or in a range of ages', () => {
		const procedure = (id: string, more: object) => ({
			resourceType: 'Procedure',
			id,
			status: 'completed',
			code: { text: `Test surgery ${id}` },
			...more
		});
		const doc = docOf([
			{
				code: '47519-4',
				entries: [
					procedure('age', { performedAge: { value: 12, unit: 'years' } }),
					procedure('range', {
						performedRange: {
							low: { value: 20, unit: 'years' },
							high: { value: 30, unit: 'years' }
						}
					})
				]
			}
		]);
		expect(row(doc, 'Test surgery age')).toMatch(/12\s?years/);
		expect(row(doc, 'Test surgery range')).toMatch(/20\s?years.*30\s?years/);
	});
	it('shows the relationship and conditions of a family member', () => {
		const doc = docOf([
			{
				entries: [
					{
						resourceType: 'FamilyMemberHistory',
						id: 'f',
						status: 'completed',
						relationship: { text: 'Test mother' },
						condition: [{ code: { text: 'Test heart disease' } }]
					}
				]
			}
		]);
		expect(row(doc, 'Test mother')).toContain('Test heart disease');
	});
	it('names contraindicated vaccines', () => {
		const doc = docOf([
			{
				code: '18776-5',
				entries: [
					{
						resourceType: 'ImmunizationRecommendation',
						id: 'i',
						recommendation: [
							{
								contraindicatedVaccineCode: [{ text: 'Test live vaccine' }],
								forecastStatus: { text: 'Contraindicated' }
							}
						]
					}
				]
			}
		]);
		expect(markdown(doc)).toContain('Test live vaccine');
	});
	const identified = (identifier: object[]) =>
		docOf([{ code: '48765-2', entries: [allergy('a', 'Test pollen')] }], [], { identifier });
	it('prints a current identifier first', async () => {
		const text = await pdfText(
			identified([
				{ use: 'old', value: 'OLD-1' },
				{ value: 'SEC-3' },
				{ use: 'official', value: 'NEW-2' }
			])
		);
		expect(text).toContain('NEW-2');
		expect(text).not.toContain('OLD-1');
	});
	it('marks an identifier that is only old', async () => {
		expect(await pdfText(identified([{ use: 'old', value: 'OLD-1' }]))).toContain('OLD-1 (old)');
	});
	it('keeps a reaction substance the screen never showed', () => {
		const doc = docOf([
			{
				code: '48765-2',
				entries: [
					allergy('a', 'Test penicillins', {
						reaction: [
							{ substance: { text: 'Test amoxicillin' }, manifestation: [{ text: 'Test hives' }] }
						]
					})
				]
			}
		]);
		const changed = editEntry(
			doc,
			undefined,
			doc.sections[0].entries[0].resource as EditableEntry,
			{ reaction: '', criticality: 'low' },
			{ text: 'Test note', locale: 'en-US' }
		);
		expect(JSON.stringify(changed.data)).toContain('Test amoxicillin');
	});
});
