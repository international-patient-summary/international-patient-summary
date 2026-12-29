import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserPdfDeps, exportPdf, paperFor, type PdfDeps } from './pdf.ts';
import {
	context,
	exampleDoc,
	fixtureDoc,
	IG_FIXTURES,
	repeatedSectionsDoc,
	scopedSafetyDoc
} from '../test-helpers.ts';
import { exportMarkdown } from './markdown.ts';
import { buildDocument } from '../fhir/composition.ts';
import { PATIENT_ASSERTED } from '../fhir/format.ts';
import { recordDecimals } from '../fhir/decimals.ts';
import { sectionModels } from '../fhir/models.ts';
import type { IpsDocument } from '../fhir/types.ts';

const FONTS = join(import.meta.dirname, '..', '..', '..', 'static', 'fonts');
const NOW = new Date('2026-11-15T12:00:00Z');

async function deps(): Promise<PdfDeps> {
	const module = await import('pdfmake/build/pdfmake.js');
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	return { pdfMake, loadFont: async (file) => readFileSync(join(FONTS, file)).toString('base64') };
}

async function pdfText(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
	let text = '';
	for (let i = 1; i <= pdf.numPages; i++) {
		const page = await pdf.getPage(i);
		const height = page.view[3];
		const content = await page.getTextContent();
		// Only what is on the page: text can be drawn past its edge, where nobody reads it.
		const seen = content.items.filter(
			(it) => 'str' in it && it.transform[5] >= 0 && it.transform[5] <= height
		);
		text += seen.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
	}
	return { pages: pdf.numPages, text: text.replace(/\s+/g, ' ') };
}

function mustShow(doc: IpsDocument, locale = 'en-US'): string[] {
	const ctx = context(locale);
	const out: string[] = [];
	for (const key of ['allergies', 'alerts']) {
		for (const section of doc.sections.filter((s) => s.key === key && s.state === 'known'))
			out.push(...sectionModels(section, doc, ctx).map((m) => m.title));
	}
	return out;
}

const squash = (s: string) => s.replace(/\s+/g, '');

describe('one-page PDF', () => {
	it.each(IG_FIXTURES)('fits %s on exactly one page, with all must-show text', async (name) => {
		const doc = exampleDoc(name);
		const result = await exportPdf(
			doc,
			context('en-US'),
			{ title: 'x.pdf', now: NOW },
			await deps()
		);
		expect(result.pageCount).toBe(1);
		expect(result.overflow).toBe(false);
		const { pages, text } = await pdfText(result.bytes);
		expect(pages).toBe(1);
		const name0 = doc.patient?.name?.[0];
		if (name0?.family) expect(text).toContain(name0.family);
		for (const s of mustShow(doc)) expect(squash(text)).toContain(squash(s));
		expect(text).toContain('Not a medical device');
		expect(text).toContain('Page 1 of 1');
		expect(result.cjk).toBe(false);
	});

	it('exports document status and missing entries beside medicines and linked results', async () => {
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resourceType: 'Composition',
					status: 'entered-in-error',
					subject: { reference: 'Patient/p' },
					section: [
						{
							code: { coding: [{ code: '10160-0' }] },
							entry: [
								{ reference: 'MedicationStatement/m' },
								{ reference: 'MedicationStatement/gone' }
							]
						},
						{
							code: { coding: [{ code: '30954-2' }] },
							entry: [{ reference: 'DiagnosticReport/r' }]
						}
					]
				},
				{ resourceType: 'Patient', id: 'p' },
				{
					resourceType: 'MedicationStatement',
					id: 'm',
					status: 'active',
					medicationCodeableConcept: { text: 'Test\rmedicine' }
				},
				{
					resourceType: 'DiagnosticReport',
					id: 'r',
					result: [{ reference: 'Observation/a' }, { reference: 'Observation/missing' }]
				},
				{
					resourceType: 'Observation',
					id: 'a',
					status: 'final',
					valueDateTime: '2026-12-31T23:59:59.9900-05:00',
					component: [{ code: { text: 'Time' }, valueTime: '08:09:10.0400' }],
					hasMember: [{ reference: 'Observation/a' }, { reference: 'Patient/p' }]
				}
			].map((resource) => ({ resource }))
		});
		expect(doc.checks.filter((c) => c.key === 'unresolvedReference')).toHaveLength(3);
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const markdown = exportMarkdown(doc, context());
		expect(markdown).toContain('Test medicine');
		for (const text of [markdown, (await pdfText(result.bytes)).text]) {
			expect(text).toContain('Entered in error');
			expect(text).toContain('1 entry in this section could not be found');
			expect(text).toContain('2 entries in this section could not be found');
			expect(squash(text)).toContain('23:59:59.9900-05:00');
			expect(text).toContain('08:09:10.0400');
		}
	});

	it('prints consent, forecasts and all result interpretations and bounds in each export', async () => {
		const raw =
			'{"resourceType":"Observation","id":"o","status":"final","code":{"text":"Panel"},"valueQuantity":{"value":4.00},"interpretation":[{"text":"First"},{"text":"Second"}],"referenceRange":[{"low":{"value":1.00}},{"high":{"value":5.000}}],"component":[{"code":{"text":"Part"},"interpretation":[{"text":"Third"},{"text":"Fourth"}]}]}';
		const result = JSON.parse(raw);
		recordDecimals(result, raw);
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resourceType: 'Composition',
					subject: { reference: 'Patient/p' },
					section: [
						{ code: { coding: [{ code: '42348-3' }] }, entry: [{ reference: 'Consent/c' }] },
						{
							code: { coding: [{ code: '18776-5' }] },
							entry: [{ reference: 'ImmunizationRecommendation/v' }]
						},
						{ code: { coding: [{ code: '30954-2' }] }, entry: [{ reference: 'Observation/o' }] }
					]
				},
				{ resourceType: 'Patient', id: 'p' },
				{
					resourceType: 'Consent',
					id: 'c',
					category: [{ text: 'Directive' }],
					provision: { type: 'deny', action: [{ text: 'Disclosure' }] }
				},
				{
					resourceType: 'ImmunizationRecommendation',
					id: 'v',
					recommendation: [
						{ vaccineCode: [{ text: 'Vaccine A' }], forecastStatus: { text: 'Contraindicated' } }
					]
				},
				result
			].map((resource) => ({ resource }))
		});
		const pdf = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		for (const text of [(await pdfText(pdf.bytes)).text, exportMarkdown(doc, context())]) {
			for (const token of [
				'Deny:Disclosure',
				'Contraindicated',
				'4.00',
				'First;Second',
				'Third;Fourth',
				'1.00',
				'5.000'
			])
				expect(squash(text)).toContain(token);
		}
	});

	it('labels age at onset separately from age at resolution in PDF and Markdown', async () => {
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resourceType: 'Composition',
					subject: { reference: 'Patient/p' },
					section: [
						{
							code: { coding: [{ code: '11450-4' }] },
							entry: [{ reference: 'Condition/c' }]
						}
					]
				},
				{ resourceType: 'Patient', id: 'p' },
				{
					resourceType: 'Condition',
					id: 'c',
					code: { text: 'Example condition' },
					onsetAge: { value: 3, unit: 'years' },
					abatementRange: { low: { value: 5, unit: 'years' }, high: { value: 7, unit: 'years' } }
				}
			].map((resource) => ({ resource }))
		});
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const pdf = squash((await pdfText(result.bytes)).text);
		expect(pdf).toContain('Onset:3years');
		expect(pdf).toContain('Resolved:5yearsto7years');
		const markdown = squash(exportMarkdown(doc, context()));
		for (const part of ['Onset', 'Resolved', '3years', '5yearsto7years'])
			expect(markdown).toContain(part);
	});

	it('prints the readable patient name when the first official name is empty', async () => {
		const doc = exampleDoc('bundle-minimal');
		doc.patient!.name = [
			{ use: 'official' },
			{ use: 'official', family: 'Rivera', given: ['Sam'] }
		];
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		expect((await pdfText(result.bytes)).text).toContain('Sam Rivera');
	});

	it('says when the patient details were edited, still on one page', async () => {
		const doc = { ...exampleDoc('bundle-ips-all-sections'), edited: true };
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		expect(result.pageCount).toBe(1);
		expect((await pdfText(result.bytes)).text).toContain(
			'This summary was edited after the document was issued'
		);
	});

	it('prints an impossible birth date as supplied without an age', async () => {
		const doc = exampleDoc('bundle-minimal');
		doc.patient!.birthDate = '2025-02-30';
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { text } = await pdfText(result.bytes);
		expect(text).toMatch(/Date of birth:\s*2025-02-30\s*Gender:/);
	});

	it('excludes refuted and inactive allergies from the danger box', async () => {
		const doc = exampleDoc('bundle-minimal');
		const allergies = doc.sections.find((s) => s.key === 'allergies')!;
		allergies.entries = [
			...allergies.entries,
			{
				reference: 'AllergyIntolerance/refuted-1',
				resource: {
					resourceType: 'AllergyIntolerance',
					id: 'refuted-1',
					criticality: 'high',
					verificationStatus: {
						coding: [
							{ system: 'http://example.org/local', code: 'R' },
							{
								system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification',
								code: 'refuted'
							}
						]
					},
					code: { text: 'Refuted Latex Allergy' },
					patient: { reference: 'Patient/p' }
				}
			},
			{
				reference: 'AllergyIntolerance/inactive-1',
				resource: {
					resourceType: 'AllergyIntolerance',
					id: 'inactive-1',
					criticality: 'high',
					clinicalStatus: { coding: [{ code: 'inactive' }] },
					code: { text: 'Inactive Shellfish Allergy' },
					patient: { reference: 'Patient/p' }
				}
			}
		];
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { text } = await pdfText(result.bytes);
		expect(text).toContain('Substance with penicillin structure');
		expect(text).not.toContain('Refuted Latex Allergy');
		expect(text).not.toContain('Inactive Shellfish Allergy');
	});

	it('keeps patient attribution on scoped absence statements in Markdown and PDF', async () => {
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resource: {
						resourceType: 'Composition',
						subject: { reference: 'Patient/p' },
						section: [
							{
								code: { coding: [{ system: 'http://loinc.org', code: '48765-2' }] },
								entry: [
									{ reference: 'AllergyIntolerance/a' },
									{ reference: 'AllergyIntolerance/n' }
								]
							},
							{
								code: { coding: [{ system: 'http://loinc.org', code: '11450-4' }] },
								entry: [{ reference: 'Condition/c' }, { reference: 'Condition/n' }]
							}
						]
					}
				},
				{ resource: { resourceType: 'Patient', id: 'p', name: [{ family: 'Alpha' }] } },
				{ resource: { resourceType: 'AllergyIntolerance', id: 'a', code: { text: 'Pollen' } } },
				{
					resource: {
						resourceType: 'AllergyIntolerance',
						id: 'n',
						code: {
							coding: [
								{
									system: 'http://snomed.info/sct',
									code: '429625007',
									display: 'No known food allergy'
								}
							]
						},
						meta: { security: [PATIENT_ASSERTED] }
					}
				},
				{ resource: { resourceType: 'Condition', id: 'c', code: { text: 'Asthma' } } },
				{
					resource: {
						resourceType: 'Condition',
						id: 'n',
						code: {
							coding: [
								{
									system: 'http://snomed.info/sct',
									code: '160245001',
									display: 'No current problems'
								}
							]
						},
						meta: { security: [PATIENT_ASSERTED] }
					}
				}
			]
		});
		const md = exportMarkdown(doc, context());
		expect(md).toContain('No known food allergy (Stated by the patient)');
		expect(md).toContain('No current problems (Stated by the patient)');
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { text } = await pdfText(result.bytes);
		expect(text).toContain('No known food allergy (Stated by the patient)');
		expect(text).toContain('No current problems (Stated by the patient)');
	});

	it('keeps the entire active dose in Plan of Care even when dropping a stopped medicine', async () => {
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resourceType: 'Composition',
					subject: { reference: 'Patient/p' },
					section: [
						{
							code: { coding: [{ system: 'http://loinc.org', code: '18776-5' }] },
							entry: [
								{ reference: 'MedicationStatement/a' },
								{ reference: 'MedicationStatement/b' }
							]
						}
					]
				},
				{ resourceType: 'Patient', id: 'p' },
				{
					resourceType: 'MedicationStatement',
					id: 'a',
					status: 'active',
					medicationCodeableConcept: { text: 'CurrentDrug' },
					dosage: [{ text: 'directions '.repeat(1200) + 'DoseEnd' }]
				},
				{
					resourceType: 'MedicationStatement',
					id: 'b',
					status: 'stopped',
					medicationCodeableConcept: { text: 'StoppedDrug' }
				}
			].map((resource) => ({ resource }))
		});
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { pages, text } = await pdfText(result.bytes);
		expect(pages).toBeGreaterThan(1);
		expect(text).toContain('CurrentDrug');
		expect(text.match(/directions/g)).toHaveLength(1200);
		expect(text).toContain('DoseEnd');
		expect(text).not.toContain('StoppedDrug');
	});

	it('keeps repeated safety sections and current medicines when another medication section is omitted', async () => {
		const dependencies = await deps();
		const layouts = vi.spyOn(dependencies.pdfMake, 'createPdf');
		const result = await exportPdf(
			repeatedSectionsDoc(80),
			context(),
			{ title: 'x.pdf', now: NOW },
			dependencies
		);
		// Full page, mandatory content alone, then the final output.
		expect(layouts).toHaveBeenCalledTimes(3);
		layouts.mockRestore();
		const { pages, text } = await pdfText(result.bytes);
		expect(result.overflow).toBe(true);
		expect(pages).toBeGreaterThan(1);
		for (const entry of [
			'Test pollen',
			'Test resin',
			'Test alert alpha',
			'Test alert beta',
			'Current test medicine'
		])
			expect(text).toContain(entry);
		expect(text).not.toContain('Historical test medicine');
		expect(result.notShown).toEqual(['medications']);
		expect(text).toContain('Not shown on this page');
		expect(text.match(/CONTINUED/g)?.length).toBe(pages);
	});

	it('shows a patient and an allergy contained in the Composition', async () => {
		const doc = buildDocument({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					fullUrl: 'urn:uuid:c',
					resource: {
						resourceType: 'Composition',
						type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
						subject: { reference: '#p' },
						contained: [
							{ resourceType: 'Patient', id: 'p', name: [{ family: 'Inside' }] },
							{
								resourceType: 'AllergyIntolerance',
								id: 'a',
								criticality: 'high',
								code: { text: 'Test penicillin' }
							}
						],
						section: [
							{
								code: { coding: [{ system: 'http://loinc.org', code: '48765-2' }] },
								entry: [{ reference: '#a' }]
							}
						]
					}
				}
			]
		});
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { text } = await pdfText(result.bytes);
		expect(text).toContain('Inside');
		expect(text).toContain('Test penicillin');
	});

	it('keeps each reaction severity and a scoped "no known" beside the allergy', async () => {
		const result = await exportPdf(
			scopedSafetyDoc(),
			context('en-US'),
			{ title: 'x.pdf', now: NOW },
			await deps()
		);
		const { text } = await pdfText(result.bytes);
		expect(squash(text)).toContain(
			squash('Test hives (Severe reaction); Test itch (Mild reaction)')
		);
		expect(squash(text)).toContain(squash('No known food allergy'));
	});

	it.each(['1e-21', '1.00e+309'])(
		'keeps %s, comparator and reference bounds in the PDF',
		async (token) => {
			const raw = JSON.stringify({
				resourceType: 'Bundle',
				type: 'document',
				entry: [
					{
						fullUrl: 'urn:uuid:c',
						resource: {
							resourceType: 'Composition',
							type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
							subject: { reference: 'urn:uuid:p' },
							section: [
								{
									code: { coding: [{ system: 'http://loinc.org', code: '30954-2' }] },
									entry: [{ reference: 'urn:uuid:panel' }]
								}
							]
						}
					},
					{
						fullUrl: 'urn:uuid:p',
						resource: { resourceType: 'Patient', name: [{ family: 'Exp' }] }
					},
					{
						fullUrl: 'urn:uuid:panel',
						resource: {
							resourceType: 'Observation',
							status: 'final',
							code: { text: 'Panel' },
							hasMember: [{ reference: 'urn:uuid:e1' }]
						}
					},
					{
						fullUrl: 'urn:uuid:e1',
						resource: {
							resourceType: 'Observation',
							status: 'final',
							code: { text: 'Trace' },
							meta: { security: [PATIENT_ASSERTED] },
							valueQuantity: { value: 1e-21, comparator: '<', unit: 'mmol/L' },
							referenceRange: [
								{ low: { value: 1e-21, unit: 'mmol/L' }, high: { value: 1e21, unit: 'mmol/L' } }
							]
						}
					}
				]
			}).replaceAll('1e-21', token);
			const data = JSON.parse(raw);
			recordDecimals(data, raw);
			const doc = buildDocument(data);
			const result = await exportPdf(
				doc,
				context('en-US'),
				{ title: 'x.pdf', now: NOW },
				await deps()
			);
			const { text } = await pdfText(result.bytes);
			expect(text).toContain('Stated by the patient');
			expect(text).toContain('<' + token);
			expect(text).toContain('1e+21');
		}
	);

	it('runs to two pages, never dropping an allergy, when must-show content cannot fit', async () => {
		const doc = fixtureDoc('eighty-allergies.json');
		const result = await exportPdf(
			doc,
			context('en-US'),
			{ title: 'x.pdf', now: NOW },
			await deps()
		);
		expect(result.overflow).toBe(true);
		const { pages, text } = await pdfText(result.bytes);
		expect(pages).toBeGreaterThanOrEqual(2);
		for (let i = 0; i < 80; i++) expect(text).toContain(`Test substance number ${i} `);
		expect(text.match(/CONTINUED/g)?.length).toBe(pages);
	});

	it.each(['its narrative', 'one entry'])(
		'loses nothing of an allergy longer than a page, written as %s',
		async (where) => {
			const words = Array.from({ length: 3000 }, (_, i) => `word${i}`);
			const entry = where === 'one entry';
			const doc = buildDocument({
				resourceType: 'Bundle',
				type: 'document',
				entry: [
					{
						fullUrl: 'urn:uuid:c',
						resource: {
							resourceType: 'Composition',
							type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
							subject: { reference: 'urn:uuid:p' },
							section: [
								{
									code: { coding: [{ system: 'http://loinc.org', code: '48765-2' }] },
									...(entry
										? { entry: [{ reference: 'urn:uuid:a' }] }
										: { text: { status: 'additional', div: `<div>${words.join(' ')}</div>` } })
								}
							]
						}
					},
					{ fullUrl: 'urn:uuid:p', resource: { resourceType: 'Patient' } },
					{
						fullUrl: 'urn:uuid:a',
						resource: { resourceType: 'AllergyIntolerance', code: { text: words.join(' ') } }
					}
				]
			});
			const result = await exportPdf(
				doc,
				context('en-US'),
				{ title: 'x.pdf', now: NOW },
				await deps()
			);
			const { pages, text } = await pdfText(result.bytes);
			expect(pages).toBeGreaterThan(1);
			const seen = new Set(text.split(' '));
			expect(words.filter((word) => !seen.has(word))).toEqual([]);
		}
	);

	const fixtures = JSON.parse(
		readFileSync(join(import.meta.dirname, '../../../../spec/fixtures/readers.json'), 'utf8')
	) as { cases: { bundle: Record<string, unknown>; narratives?: string[] }[] };
	const story = fixtures.cases.find((item) => item.narratives)!;

	it('prints each RR-2 narrative once in the PDF and default Markdown', async () => {
		const doc = buildDocument(story.bundle);
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { text } = await pdfText(result.bytes);
		const markdown = exportMarkdown(doc, context(), { now: NOW });
		for (const phrase of story.narratives!) {
			expect(text.split(phrase)).toHaveLength(2);
			expect(markdown.split(phrase.replaceAll('&', '&amp;'))).toHaveLength(2);
		}
		expect(result.notShown).toEqual([]);
	});

	it('names a narrative omitted to fit, keeping the allergy text', async () => {
		const doc = buildDocument(story.bundle);
		doc.sections.find((s) => s.key === 'patientStory')!.narrative =
			'<div>' + 'LongStory '.repeat(1600) + '</div>';
		const result = await exportPdf(doc, context(), { title: 'x.pdf', now: NOW }, await deps());
		const { pages, text } = await pdfText(result.bytes);
		expect(pages).toBe(1);
		expect(result.notShown).toEqual(['patientStory']);
		expect(text).toContain('Example pollen & resin');
		expect(text).not.toContain('LongStory');
		expect(text).toContain('Section present');
		expect(text).toContain('Not shown on this page: Patient story');
	});

	it('lists exactly the trimmed sections on the "Not shown" line', async () => {
		const doc = fixtureDoc('eighty-allergies.json');
		const result = await exportPdf(
			doc,
			context('en-US'),
			{ title: 'x.pdf', now: NOW },
			await deps()
		);
		const { text } = await pdfText(result.bytes);
		const ctx = context('en-US');
		if (result.notShown.length) {
			const line = ctx.t('summary.notShown', {
				sections: result.notShown.map((k) => ctx.t(`sections.${k}.title`)).join(', ')
			});
			expect(squash(text)).toContain(squash(line));
		} else expect(text).not.toContain('Not shown on this page');
	});

	it('embeds the CJK font only when the content has CJK text', async () => {
		const result = await exportPdf(
			exampleDoc('bundle-minimal'),
			context('zh-CN'),
			{ title: 'x.pdf', now: NOW },
			await deps()
		);
		expect(result.cjk).toBe(true);
		expect(result.pageCount).toBe(1);
		expect(result.missingCharacters).toBe(false);
	});

	it('chooses US Letter for en-US and A4 elsewhere', () => {
		expect(paperFor('en-US')).toBe('LETTER');
		expect(paperFor('en-GB')).toBe('A4');
		expect(paperFor('en-US', 'A4')).toBe('A4');
	});
});

describe('browserPdfDeps', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('loads a font file from the base address as base64, in chunks', async () => {
		const bytes = new Uint8Array(0x8000 * 2 + 5).map((_, i) => i % 251);
		const fetched: string[] = [];
		vi.stubGlobal('fetch', async (url: string) => {
			fetched.push(url);
			return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
		});
		const { pdfMake, loadFont } = await browserPdfDeps('/fonts/');
		expect(typeof pdfMake.createPdf).toBe('function');
		const base64 = await loadFont('Font.ttf');
		expect(fetched).toEqual(['/fonts/Font.ttf']);
		expect(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))).toEqual(bytes);
	});

	it('refuses a font file the server does not have', async () => {
		vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
		const { loadFont } = await browserPdfDeps('/fonts/');
		await expect(loadFont('Missing.ttf')).rejects.toThrow('font Missing.ttf: HTTP 404');
	});
});
