// What the one-page PDF must not hide (F-EXP-3): signs the bundled fonts cannot
// draw, allergies that could not be read, and an allergy written only as text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportPdf, printable, type PdfDeps } from './pdf.ts';
import { formatQuantityValue } from '../fhir/format.ts';
import type { IpsDocument } from '../fhir/types.ts';
import { allergiesDoc, context } from '../test-helpers.ts';

const FONTS = join(import.meta.dirname, '..', '..', '..', 'static', 'fonts');

/** Whether a font's Unicode cmap (format 4 or 12) has a glyph for a code point. */
function glyphs(file: string): (codePoint: number) => boolean {
	const bytes = readFileSync(join(FONTS, file));
	const tables = bytes.readUInt16BE(4);
	let cmap = 0;
	for (let i = 0; i < tables; i++)
		if (bytes.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap')
			cmap = bytes.readUInt32BE(12 + i * 16 + 8);
	const has = new Set<number>();
	for (let i = 0; i < bytes.readUInt16BE(cmap + 2); i++) {
		const at = cmap + bytes.readUInt32BE(cmap + 4 + i * 8 + 4);
		const format = bytes.readUInt16BE(at);
		if (format === 12)
			for (let g = 0; g < bytes.readUInt32BE(at + 12); g++) {
				const group = at + 16 + g * 12;
				for (let c = bytes.readUInt32BE(group); c <= bytes.readUInt32BE(group + 4); c++) has.add(c);
			}
		if (format === 4) {
			const segments = bytes.readUInt16BE(at + 6) / 2;
			for (let s = 0; s < segments; s++) {
				const end = bytes.readUInt16BE(at + 14 + s * 2);
				const start = bytes.readUInt16BE(at + 16 + segments * 2 + s * 2);
				for (let c = start; c <= end && c < 0xffff; c++) has.add(c);
			}
		}
	}
	return (codePoint) => has.has(codePoint);
}

async function pdfText(doc: IpsDocument): Promise<string> {
	const module = await import('pdfmake/build/pdfmake.js');
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	const { bytes } = await exportPdf(
		doc,
		context(),
		{ title: 'x.pdf', now: new Date('2026-12-22T12:00:00Z') },
		{ pdfMake, loadFont: async (file) => readFileSync(join(FONTS, file)).toString('base64') }
	);
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
	const { items } = await (await pdf.getPage(1)).getTextContent();
	return items
		.map((item) => ('str' in item ? item.str : ''))
		.join(' ')
		.replace(/\s+/g, ' ');
}

describe('signs in the PDF', () => {
	it.each(['NotoSans-Regular.ttf', 'NotoSans-Bold.ttf', 'NotoSansSC-Regular.otf'])(
		'%s has a glyph for every sign the formatter writes',
		(font) => {
			const has = glyphs(font);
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
