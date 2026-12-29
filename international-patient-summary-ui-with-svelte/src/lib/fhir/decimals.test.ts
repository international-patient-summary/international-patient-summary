// F-VIEW-8: a laboratory result keeps its precision and is shown with all of it.
import { describe, expect, it } from 'vitest';
import { exportMarkdown } from '../export/markdown.ts';
import { viewer } from '../state.svelte.ts';
import { context } from '../test-helpers.ts';
import { TourService } from '../service/tour-service.ts';
import { exportJson } from '../export/json.ts';
import { exportYaml } from '../export/yaml.ts';
import { formatWritten, recordDecimals, stringifyWritten, writtenNumber } from './decimals.ts';
import { sectionModels } from './models.ts';
import { parseText } from './parse.ts';

it('switches digit and sign rules with the locale without reusing a result', () => {
	expect(formatWritten('-4.00', 'en-GB')).toBe('-4.00');
	expect(formatWritten('3.10', 'de-DE')).toBe('3,10');
	expect(formatWritten('3.20', 'de-DE')).toBe('3,20');
	expect(formatWritten('3.20', 'en-GB')).toBe('3.20');
});

const quantity = (value: string) => `{"value":${value},"unit":"mmol/L"}`;
const BUNDLE = `{"resourceType":"Bundle","type":"document","entry":[
 {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
  "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
  "subject":{"reference":"urn:uuid:p"},
  "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"30954-2"}]},
   "entry":[{"reference":"urn:uuid:o"},{"reference":"urn:uuid:r"}]}]}},
 {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient"}},
 {"fullUrl":"urn:uuid:o","resource":{"resourceType":"Observation","status":"final",
  "code":{"text":"Potassium"},"valueQuantity":${quantity('4.00')},
  "referenceRange":[{"low":${quantity('3.50')},"high":${quantity('1234.0')}}],
  "component":[{"code":{"text":"Part"},"valueQuantity":${quantity('0.12345678901234567890')}}]}},
 {"fullUrl":"urn:uuid:r","resource":{"resourceType":"Observation","status":"final",
  "code":{"text":"Titre"},"valueRatio":{"numerator":{"value":1.0},"denominator":{"value":128.0}}}}
]}`;

const SHOWN = ['4.00', '3.50', '1,234.0', '0.12345678901234567890', '1.0 / 128.0'];
const spaces = (text: string) => text.replaceAll('\xa0', ' ');

function load() {
	const parsed = parseText(BUNDLE, { filename: 'a.json' });
	expect(viewer.open({ ...parsed, source: { kind: 'text' } })).toBe(true);
	return viewer.doc!;
}

describe('laboratory result precision', () => {
	it('is shown in full on screen and in the Markdown', () => {
		const doc = load();
		const results = doc.sections.find((s) => s.key === 'results')!;
		const screen = spaces(
			JSON.stringify(sectionModels(results, doc, context()), (key, value) =>
				key === 'resource' ? undefined : value
			)
		);
		const text = spaces(exportMarkdown(doc, context(), { now: new Date(0) })).replaceAll('\\', '');
		for (const digits of SHOWN) {
			expect(screen).toContain(digits);
			expect(text).toContain(digits);
		}
	});

	it('is shown in full in an entry’s source', () => {
		const doc = load();
		const entry = doc.sections.find((s) => s.key === 'results')!.entries[0];
		expect(stringifyWritten(entry.resource, 2)).toContain('"value": 4.00');
		expect(stringifyWritten(entry.resource)).toContain('0.12345678901234567890');
	});

	it('is kept by the public tour', async () => {
		const tour = new TourService();
		const { id } = await tour.create(JSON.parse(BUNDLE), BUNDLE);
		const found = await tour.read(id);
		expect(found.rawJson).toContain(id);
		expect(exportJson(found.bundle as never, found.rawJson)).toContain('"value": 4.00');
	});
});

describe('written numbers', () => {
	it('are recorded only where reading a number would lose a digit', () => {
		const text = '{"a":{"value":1.50,"n":2},"s":"3.0","list":[4.0]}';
		const data = JSON.parse(text);
		recordDecimals(data, text);
		expect(writtenNumber(data.a)).toBe('1.50');
		expect(writtenNumber(data.a, 'n')).toBeUndefined();
		expect(writtenNumber(data.list, '0')).toBe('4.0');
		expect(writtenNumber(data, 's')).toBeUndefined();
		data.a.value = 9;
		expect(writtenNumber(data.a)).toBeUndefined();
	});

	it.each([
		['1234567.50', 'en-US', '1,234,567.50'],
		['-0.50', 'de-DE', '-0,50'],
		['12345678901234567890.0', 'en-US', '12,345,678,901,234,567,890.0'],
		['1.50e3', 'en-US', '1.50e3']
	])('writes %s in %s with every digit', (written, locale, shown) => {
		expect(formatWritten(written, locale)).toBe(shown);
	});
});

describe('exponent precision (1e-21, 1e+21)', () => {
	const EXP_BUNDLE = `{"resourceType":"Bundle","type":"document","entry":[
 {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
  "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
  "subject":{"reference":"urn:uuid:p"},
  "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"30954-2"}]},
   "entry":[{"reference":"urn:uuid:e1"},{"reference":"urn:uuid:e2"}]}]}},
 {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient"}},
 {"fullUrl":"urn:uuid:e1","resource":{"resourceType":"Observation","status":"final",
  "code":{"text":"Trace"},"valueQuantity":{"value":1e-21,"comparator":"<","unit":"mmol/L"},
  "referenceRange":[{"low":{"value":1e-21,"unit":"mmol/L"},"high":{"value":1e+21,"unit":"mmol/L"}}]}},
 {"fullUrl":"urn:uuid:e2","resource":{"resourceType":"Observation","status":"final",
  "code":{"text":"Count"},"valueQuantity":{"value":1e+21,"unit":"1/L"}}}
]}`;

	it('preserves 1e-21, 1e+21, comparator and reference bounds on screen, Markdown, JSON and YAML', () => {
		const parsed = parseText(EXP_BUNDLE, { filename: 'exp.json' });
		expect(viewer.open({ ...parsed, source: { kind: 'text' } })).toBe(true);
		const doc = viewer.doc!;
		const results = doc.sections.find((s) => s.key === 'results')!;
		const screen = spaces(
			JSON.stringify(sectionModels(results, doc, context()), (key, value) =>
				key === 'resource' ? undefined : value
			)
		);
		const md = spaces(exportMarkdown(doc, context(), { now: new Date(0) })).replaceAll('\\', '');
		for (const token of ['<1e-21', '1e-21 mmol/L to 1e+21 mmol/L', '1e+21']) {
			expect(screen).toContain(token);
		}
		expect(md).toContain('&lt;1e-21 mmol/L');
		expect(md).toContain('1e-21 mmol/L to 1e+21 mmol/L');
		expect(md).toContain('1e+21 1/L');
		expect(exportJson(doc.bundle, viewer.loaded?.rawJson)).toContain('1e-21');
		expect(exportYaml(doc.bundle, 'YAML', viewer.loaded?.rawJson)).toContain('1e-21');
		expect(exportYaml(doc.bundle, 'YAML', viewer.loaded?.rawJson)).toContain('1e+21');
	});

	it('shows an exponent beyond the finite range but never makes a meter from it', () => {
		const raw = EXP_BUNDLE.replaceAll('1e-21', '1.00e+309');
		const parsed = parseText(raw, { filename: 'exp.json' });
		expect(viewer.open({ ...parsed, source: { kind: 'text' } })).toBe(true);
		const doc = viewer.doc!;
		const results = doc.sections.find((s) => s.key === 'results')!;
		const first = sectionModels(results, doc, context())[0];
		expect(first).toMatchObject({ value: '<1.00e+309', meter: undefined });
		expect(spaces(exportMarkdown(doc, context())).replaceAll('\\', '')).toContain(
			'&lt;1.00e+309 mmol/L'
		);
		expect(exportJson(doc.bundle, viewer.loaded?.rawJson)).toContain('1.00e+309');
		const yaml = exportYaml(doc.bundle, 'YAML', viewer.loaded?.rawJson);
		expect(parseText(yaml, { filename: 'exp.yaml' }).rawJson).toContain('1.00e+309');
	});

	it('records exponent numbers even when String(Number(n)) === n', () => {
		const text = '{"a":{"value":1e-21},"b":{"value":1e+21}}';
		const data = JSON.parse(text);
		recordDecimals(data, text);
		expect(writtenNumber(data.a)).toBe('1e-21');
		expect(writtenNumber(data.b)).toBe('1e+21');
	});
});
