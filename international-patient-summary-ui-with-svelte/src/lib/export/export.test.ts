import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Bundle, Composition } from 'fhir/r4';
import { parse } from 'yaml';
import { exportFilename } from './filename.ts';
import { exportJson } from './json.ts';
import { lint } from 'markdownlint/sync';
import { escapeMarkdown, exportMarkdown } from './markdown.ts';
import { exportYaml } from './yaml.ts';
import { buildDocument } from '../fhir/composition.ts';
import { parseText } from '../fhir/parse.ts';
import { viewer } from '../state.svelte.ts';
import {
	context,
	exampleDoc,
	exampleJson,
	fixtureDoc,
	fixtureText,
	IG_FIXTURES,
	scopedSafetyDoc
} from '../test-helpers.ts';

const NOW = new Date('2026-11-15T12:00:00Z');

describe('filenames', () => {
	it.each(IG_FIXTURES)('names %s by its Composition date only', (name) => {
		const doc = exampleDoc(name);
		const filename = exportFilename(doc, 'pdf');
		expect(filename).toMatch(/^international-patient-summary(-\d{4}(-\d{2}(-\d{2})?)?)?\.pdf$/);
		const patientText = JSON.stringify([doc.patient?.name, doc.patient?.identifier]);
		for (const word of patientText.match(/[A-Za-z0-9]{3,}/g) ?? [])
			if (
				![
					'use',
					'official',
					'system',
					'value',
					'given',
					'family',
					'text',
					'http',
					'https',
					'www',
					'org'
				].includes(word)
			)
				expect(filename.includes(word), word).toBe(false);
	});
});

describe('JSON and YAML exports', () => {
	it.each(IG_FIXTURES)('round-trips %s through JSON', (name) => {
		const source = exampleJson(name);
		expect(JSON.parse(exportJson(source as never))).toEqual(source);
	});

	it.each(IG_FIXTURES)('round-trips %s through YAML, through the app parser', (name) => {
		const source = exampleJson(name);
		const yaml = exportYaml(source, 'Comment line one\nline two');
		expect(yaml.startsWith('# Comment line one\n# line two\n')).toBe(true);
		expect(parseText(yaml, { filename: 'x.yaml' }).data).toEqual(source);
	});

	it('quotes strings YAML would read as another type, and keeps key order', () => {
		const source = {
			b: 'no',
			a: '0123',
			c: '1.10',
			d: 'true',
			e: '2024-01-01',
			f: 'null',
			g: '.inf',
			h: '~',
			i: ''
		};
		const yaml = exportYaml(source, 'c');
		expect(parse(yaml, { schema: 'core' })).toEqual(source);
		expect(Object.keys(parse(yaml))).toEqual(Object.keys(source));
	});

	it('regenerated YAML twins equal their JSON fixtures', () => {
		for (const name of IG_FIXTURES) {
			const yaml = readFileSync(
				join(import.meta.dirname, '..', '..', '..', 'static', 'examples', `${name}.yaml`),
				'utf8'
			);
			expect(parse(yaml, { schema: 'core' })).toEqual(exampleJson(name));
		}
	});
});

describe('Markdown export', () => {
	it.each(['en-US', 'en-GB', 'cy-001', 'zh-CN'])(
		'matches the snapshot for every fixture in %s',
		(locale) => {
			const ctx = context(locale);
			for (const name of IG_FIXTURES)
				expect(
					exportMarkdown(exampleDoc(name), ctx, {
						now: NOW,
						includeCodes: true,
						includeNarrative: true
					})
				).toMatchSnapshot(`${name}`);
		}
	);

	it('prints the text of a section that has nothing else', () => {
		const bundle = exampleJson('bundle-minimal') as Bundle;
		const composition = bundle.entry![0].resource as Composition;
		const div = '<div xmlns="http://www.w3.org/1999/xhtml">Only these words</div>';
		composition.section!.push(
			{ title: 'Own section', code: { text: 'Own' }, text: { status: 'generated', div } },
			{
				title: 'Another section',
				emptyReason: { text: 'No structured data supplied' },
				text: { status: 'additional', div: '<div>Additional details</div>' }
			},
			{
				title: 'Procedures',
				code: { coding: [{ system: 'http://loinc.org', code: '47519-4' }] },
				text: { status: 'generated', div }
			}
		);
		const ctx = context('en-US');
		const md = exportMarkdown(buildDocument(bundle), ctx, { now: NOW });
		expect(md.split('Only these words')).toHaveLength(3);
		expect(md).toContain('No structured data supplied');
		expect(md).toContain('> Additional details');
		expect(md.split(ctx.t('state.narrativeOnly'))).toHaveLength(3);
	});

	it('always has the three required sections and every section heading', () => {
		const ctx = context('en-US');
		const md = exportMarkdown(exampleDoc('bundle-no-info-required-sections'), ctx, { now: NOW });
		for (const title of [
			'Medication summary',
			'Allergies and intolerances',
			'Problem list',
			'Immunizations'
		])
			expect(md).toContain(`## ${title}`);
		expect(md).toContain('\nInformation unavailable — No information available\n');
		expect(md).toContain('Not a medical device');
	});

	// P6-T4: markdownlint's default rules, except line length (table rows and
	// clinical text are long by nature).
	it('passes markdownlint for every fixture and locale', () => {
		const all: string[] = [];
		for (const locale of ['en-US', 'en-GB', 'cy-001', 'zh-CN'])
			for (const name of IG_FIXTURES) {
				const where = `${locale} ${name}`;
				const md = exportMarkdown(exampleDoc(name), context(locale), {
					now: NOW,
					includeCodes: true,
					includeNarrative: true
				});
				const result = lint({ strings: { [where]: md }, config: { default: true, MD013: false } });
				all.push(
					...result[where].map(
						(e) =>
							`${where}: ${e.lineNumber} ${e.ruleNames[0]} ${e.errorDetail ?? ''} ${e.errorContext ?? ''}`
					)
				);
			}
		expect(all).toEqual([]);
	});

	it('is well-formed Markdown for every fixture and locale', () => {
		for (const locale of ['en-US', 'en-GB', 'cy-001', 'zh-CN'])
			for (const name of IG_FIXTURES) {
				const md = exportMarkdown(exampleDoc(name), context(locale), {
					now: NOW,
					includeCodes: true,
					includeNarrative: true
				});
				const lines = md.split('\n');
				const where = `${locale} ${name}`;
				expect(lines.filter((l) => /^# /.test(l)).length, where).toBe(1);
				expect(md.endsWith('\n'), where).toBe(true);
				expect(
					lines.some((l) => /\s$/.test(l)),
					`${where}: trailing space`
				).toBe(false);
				lines.forEach((line, i) => {
					if (/^#{1,6} /.test(line)) {
						if (i > 0) expect(lines[i - 1], `${where}: blank before heading ${i}`).toBe('');
						expect(lines[i + 1], `${where}: blank after heading ${i}`).toBe('');
					}
				});
				// Every table row has the header's column count (escaped pipes excluded).
				const cells = (l: string) => l.replace(/\\\|/g, '').split('|').length;
				for (let i = 0; i < lines.length; i++) {
					if (!lines[i].startsWith('| ') || !lines[i + 1]?.startsWith('| ---')) continue;
					expect(lines[i - 1], `${where}: blank before table ${i}`).toBe('');
					const n = cells(lines[i]);
					let j = i + 1;
					for (; lines[j]?.startsWith('|'); j++)
						expect(cells(lines[j]), `${where}: row ${j}`).toBe(n);
					expect(lines[j], `${where}: blank after table ${j}`).toBe('');
				}
			}
	});

	it('keeps clinical text inert', () => {
		const md = exportMarkdown(fixtureDoc('injection.json'), context('en-US'), { now: NOW });
		expect(md).not.toContain('<script>');
		expect(md).toContain(
			'Pipe \\| star \\* under\\_score \\# &lt;script\\>alert(1)&lt;/script\\> \\`tick\\`'
		);
		expect(escapeMarkdown('a|b')).toBe('a\\|b');
	});

	it('writes narrative as plain text only when asked', () => {
		const doc = fixtureDoc('hostile-narrative.json');
		const ctx = context('en-US');
		expect(exportMarkdown(doc, ctx, { now: NOW })).not.toContain('Narrative');
		const md = exportMarkdown(doc, ctx, { now: NOW, includeNarrative: true });
		expect(md).toContain('> Heading');
		expect(md).not.toMatch(/<p|<a /);
		void fixtureText;
	});
});

describe('markdown of unusual entries', () => {
	it('keeps a bare web address inert', () => {
		expect(escapeMarkdown('see www.example.org now')).toBe('see www\\.example.org now');
	});

	it('lists a report and then its results, and says when an entry could not be found', () => {
		const ctx = context('en-US');
		const mixed = exportMarkdown(fixtureDoc('mixed-entries.json'), ctx, {
			now: NOW,
			includeCodes: true
		});
		expect(mixed).toContain('Blood panel');
		expect(mixed).toContain('Heart rate');
		const broken = exportMarkdown(fixtureDoc('broken-reference.json'), ctx, { now: NOW });
		expect(broken).toContain('could not be found');
	});
});

describe('exportFilename dates', () => {
	const named = (date: string | undefined, format: 'json' | 'pdf' = 'json') =>
		exportFilename({ composition: { date } } as never, format);

	it('uses the Composition date at the precision it has, and never anything else', () => {
		expect(named('2026-09-30T10:00:00Z')).toBe('international-patient-summary-2026-09-30.json');
		expect(named('2026-09')).toBe('international-patient-summary-2026-09.json');
		expect(named('2026', 'pdf')).toBe('international-patient-summary-2026.pdf');
		expect(named(undefined)).toBe('international-patient-summary.json');
		expect(named('last week')).toBe('international-patient-summary.json');
	});
});

describe('exportMarkdown with little stated', () => {
	it('says "not stated" for a patient and document that state nothing', () => {
		const doc = exampleDoc('bundle-minimal');
		const bare = {
			...doc,
			patient: undefined,
			composition: { ...doc.composition, title: undefined, date: undefined, author: [] },
			language: undefined,
			version: undefined
		} as unknown as typeof doc;
		const md = exportMarkdown(bare, context(), { now: NOW });
		expect(md).toContain('Not stated');
		expect(md).not.toContain('undefined');
	});

	it('lists a deceased patient, and a record with only one field as a bullet', () => {
		const doc = fixtureDoc('sparse-patient.json');
		const md = exportMarkdown(doc, context(), { now: NOW, includeCodes: false });
		expect(md).toMatch(/^- \*\*/m);
		expect(md).toMatch(/^- /m);
	});
});

describe('allergy safety in Markdown', () => {
	it('keeps each reaction severity and a scoped "no known" beside the allergy', () => {
		const md = exportMarkdown(scopedSafetyDoc(), context('en-US'), { now: NOW });
		expect(md).toContain(escapeMarkdown('Test hives (Severe reaction); Test itch (Mild reaction)'));
		expect(md).toContain('- No known food allergy');
	});
});

describe('YAML to JSON round trip with leading-zero decimal', () => {
	it('keeps 04.00 as 4.00 across YAML -> JSON -> reopen', () => {
		const yaml = [
			'resourceType: Bundle',
			'type: document',
			'entry:',
			'  - fullUrl: urn:uuid:c',
			'    resource:',
			'      resourceType: Composition',
			'      type:',
			'        coding:',
			'          - system: http://loinc.org',
			'            code: 60591-5',
			'      subject:',
			'        reference: urn:uuid:p',
			'      section:',
			'        - code:',
			'            coding:',
			'              - system: http://loinc.org',
			'                code: 30954-2',
			'          entry:',
			'            - reference: urn:uuid:o',
			'  - fullUrl: urn:uuid:p',
			'    resource:',
			'      resourceType: Patient',
			'  - fullUrl: urn:uuid:o',
			'    resource:',
			'      resourceType: Observation',
			'      status: final',
			'      code:',
			'        text: Potassium',
			'      valueQuantity:',
			'        value: 04.00',
			'        unit: mmol/L'
		].join('\n');
		const first = parseText(yaml, { filename: 'obs.yaml' });
		expect(viewer.open({ ...first, source: { kind: 'text' } })).toBe(true);
		const exported = exportJson(viewer.doc!.bundle, viewer.loaded?.rawJson);
		expect(exported).toContain('"value": 4.00');
		const reopened = parseText(exported, { filename: 'obs.json' });
		expect(viewer.open({ ...reopened, source: { kind: 'text' } })).toBe(true);
		const md = exportMarkdown(viewer.doc!, context('en-US'), { now: NOW });
		expect(md).toContain('4.00');
	});
});
