// Follow-up to the 31 December 2026 audit: a reaction's substance in the PDF,
// and AU10's several and weekly dosages. All data is fictional.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportPdf, type PdfDeps } from './pdf.ts';
import { exportMarkdown } from './markdown.ts';
import { buildDocument } from '../fhir/composition.ts';
import { context } from '../test-helpers.ts';

const FONTS = join(import.meta.dirname, '..', '..', '..', 'static', 'fonts');
const ctx = context('en-US');

async function deps(): Promise<PdfDeps> {
	const module = await import('pdfmake/build/pdfmake.js');
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	return { pdfMake, loadFont: async (file) => readFileSync(join(FONTS, file)).toString('base64') };
}

async function pdfText(doc: ReturnType<typeof docOf>): Promise<string> {
	const { bytes } = await exportPdf(doc, ctx, { title: 'x.pdf' }, await deps());
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
	let out = '';
	for (let i = 1; i <= pdf.numPages; i++) {
		const content = await (await pdf.getPage(i)).getTextContent();
		out += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
	}
	return out.replace(/\s+/g, ' ');
}

function docOf(code: string, resource: { resourceType: string; [key: string]: unknown }) {
	const composition = {
		resourceType: 'Composition',
		subject: { reference: 'Patient/p' },
		section: [
			{
				code: { coding: [{ system: 'http://loinc.org', code }] },
				entry: [{ reference: `${resource.resourceType}/r` }]
			}
		]
	};
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [composition, { resourceType: 'Patient', id: 'p' }, { ...resource, id: 'r' }].map(
			(r) => ({ resource: r })
		)
	});
}

it('prints the substance a reaction names', async () => {
	const doc = docOf('48765-2', {
		resourceType: 'AllergyIntolerance',
		code: { text: 'Test penicillins' },
		reaction: [{ substance: { text: 'Test amoxicillin' }, manifestation: [{ text: 'Test hives' }] }]
	});
	expect(await pdfText(doc)).toContain('Reaction substance: Test amoxicillin (Test hives)');
});

describe('AU10', () => {
	const dose = (value: number, repeat: object) => ({
		doseAndRate: [{ doseQuantity: { value, unit: 'mg' } }],
		timing: { repeat }
	});
	const medicine = (dosage: object[]) =>
		docOf('10160-0', {
			resourceType: 'MedicationStatement',
			status: 'active',
			medicationCodeableConcept: { text: 'Test methotrexate' },
			dosage
		});
	// A dose is written with a no-break space before its unit.
	const row = (dosage: object[]) =>
		exportMarkdown(medicine(dosage), ctx)
			.replace(/\u{a0}/gu, ' ')
			.split('\n')
			.find((line) => line.includes('Test methotrexate'));

	it('shows the dose and frequency of 7.5 mg once a week', async () => {
		const weekly = [dose(7.5, { frequency: 1, period: 1, periodUnit: 'wk' })];
		expect(row(weekly)).toContain('| 7.5 mg, 1 times every 1 week |');
		expect(await pdfText(medicine(weekly))).toMatch(/7\.5\smg, 1 times every 1 week/);
	});
	it('takes a period with no stated frequency as once in it', () => {
		expect(row([dose(7.5, { period: 1, periodUnit: 'wk' })])).toContain(
			'| 7.5 mg, 1 times every 1 week |'
		);
	});
	it('shows both of 10 mg in the morning and 5 mg in the evening', () => {
		expect(row([dose(10, { when: ['MORN'] }), dose(5, { when: ['EVE'] })])).toContain(
			'| 10 mg, MORN; 5 mg, EVE |'
		);
	});
});
