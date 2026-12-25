// What the one-page PDF must not hide (F-EXP-3): signs the bundled fonts cannot
// draw, allergies that could not be read, and an allergy written only as text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { drawsOf, runsOf } from './glyphs.ts';
import { exportPdf, printable, type PdfDeps } from './pdf.ts';
import { formatQuantityValue } from '../fhir/format.ts';
import type { IpsDocument } from '../fhir/types.ts';
import { allergiesDoc, allergyReference, context, exampleDoc } from '../test-helpers.ts';

const FONTS = join(import.meta.dirname, '..', '..', '..', 'static', 'fonts');

const base64 = (file: string) => readFileSync(join(FONTS, file)).toString('base64');

async function pdfOf(doc: IpsDocument, locale?: string) {
	const module = await import('pdfmake/build/pdfmake.js');
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	const result = await exportPdf(
		doc,
		context(locale),
		{ title: 'x.pdf', now: new Date('2026-12-22T12:00:00Z') },
		{ pdfMake, loadFont: async (file) => base64(file) }
	);
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const pdf = await pdfjs.getDocument({ data: result.bytes.slice(), useSystemFonts: false })
		.promise;
	const { items } = await (await pdf.getPage(1)).getTextContent();
	const text = items
		.map((item) => ('str' in item ? item.str : ''))
		.join(' ')
		.replace(/\s+/g, ' ');
	return { ...result, text };
}

const pdfText = async (doc: IpsDocument) => (await pdfOf(doc)).text;

describe('signs in the PDF', () => {
	it.each(['NotoSans-Regular.ttf', 'NotoSans-Bold.ttf', 'NotoSansSC-Regular.otf'])(
		'%s has a glyph for every sign the formatter writes',
		(font) => {
			const has = drawsOf(base64(font));
			expect(has('A'.codePointAt(0)!)).toBe(true);
			for (const comparator of ['<', '<=', '>=', '>'] as const) {
				const words = formatQuantityValue({ value: 90, comparator, unit: 'mL/min' }, 'en-US');
				for (const sign of printable(JSON.stringify(words)))
					expect(has(sign.codePointAt(0)!), `${comparator}: ${sign}`).toBe(true);
			}
			for (const sign of printable('≤≥≈')) expect(has(sign.codePointAt(0)!), sign).toBe(true);
		}
	);

	it('writes at least and at most differently', () => {
		expect(printable('≥90')).toBe('>=90');
		expect(printable('≤90')).toBe('<=90');
	});
});

describe('the PDF danger box', () => {
	const resolved = { clinicalStatus: { coding: [{ code: 'resolved' }] } };

	it('says when an allergy entry could not be found', async () => {
		const text = await pdfText(allergiesDoc({ add: ['urn:uuid:gone'] }));
		expect(text).toContain('penicillin');
		expect(text).toContain('1 entry in this section could not be found');
	});

	it('never says "no active allergies" while an entry is unresolved', async () => {
		const text = await pdfText(allergiesDoc({ allergy: resolved, add: ['urn:uuid:gone'] }));
		expect(text).not.toContain('No active allergies');
		expect(text).toContain('1 entry in this section could not be found');
		expect(await pdfText(allergiesDoc({ allergy: resolved }))).toContain('No active allergies');
	});

	it('prints an allergy written only as text', async () => {
		const text = await pdfText(
			allergiesDoc({
				only: [],
				narrative: '<div xmlns="http://www.w3.org/1999/xhtml">Penicillin: anaphylaxis</div>'
			})
		);
		expect(text).toContain('No structured entries');
		expect(text).toContain('Penicillin: anaphylaxis');
	});
});

describe('the font of each run of text', () => {
	const latin = (c: number) => c < 0x250;
	const han = (c: number) => c < 0x80 || (c >= 0x4e00 && c < 0xa000);

	it('takes the first font that draws a character, and says when none does', () => {
		expect(runsOf('Siân Ŵyn 王', [latin, han])).toEqual([
			{ text: 'Siân Ŵyn ', font: 0 },
			{ text: '王', font: 1 }
		]);
		expect(runsOf('王 小 A', [latin, han])).toEqual([
			{ text: '王 小 ', font: 1 },
			{ text: 'A', font: 0 }
		]);
		expect(runsOf('A م', [latin, han])).toEqual([
			{ text: 'A ', font: 0 },
			{ text: 'م', font: -1 }
		]);
		expect(runsOf('', [latin])).toEqual([]);
	});

	it('never splits a letter from its marks, and ignores what is not drawn', () => {
		// The font has the letter but not its mark, so it cannot draw the two.
		const accented = 'e\u{301}';
		const joined = 'a\u{200d}\nb';
		expect(runsOf(accented, [latin])).toEqual([{ text: accented, font: -1 }]);
		expect(runsOf(joined, [latin])).toEqual([{ text: joined, font: 0 }]);
	});
});

describe('names the fonts can and cannot draw', () => {
	const NOTE = 'Some characters could not be printed and show as empty boxes.';
	const named = (family: string) => {
		const doc = exampleDoc('bundle-minimal');
		doc.patient!.name = [{ text: family }];
		return doc;
	};

	it('draws Welsh and Chinese in one name, and says nothing', async () => {
		const { text, missingCharacters, cjk } = await pdfOf(named('Siân Ŵyn 王'));
		expect(text.replace(/\s/g, '')).toContain('SiânŴyn王');
		expect({ missingCharacters, cjk }).toEqual({ missingCharacters: false, cjk: true });
		expect(text).not.toContain(NOTE);
	});

	it.each([
		['Arabic', 'محمد'],
		['Hebrew', 'דוד'],
		['Thai', 'สมชาย']
	])('says on the page that %s is not drawn', async (_script, name) => {
		const { text, missingCharacters, cjk } = await pdfOf(named(name));
		expect({ missingCharacters, cjk }).toEqual({ missingCharacters: true, cjk: false });
		expect(text).toContain(NOTE);
	});

	it('says so in the language of the page', async () => {
		const { text } = await pdfOf(named('محمد'), 'zh-CN');
		expect(text.replace(/\s/g, '')).toContain('部分字符无法打印');
	});
});

it('keeps an allergy even if a report incorrectly lists it as a result', async () => {
	const doc = allergiesDoc({
		allergy: { code: { text: 'Test allergen' }, criticality: 'high' },
		add: ['urn:uuid:report'],
		resources: [
			{
				fullUrl: 'urn:uuid:report',
				resource: {
					resourceType: 'DiagnosticReport',
					status: 'final',
					code: { text: 'Test report' },
					result: [{ reference: allergyReference() }]
				}
			}
		]
	});
	expect(await pdfText(doc)).toContain('Test allergen');
});
