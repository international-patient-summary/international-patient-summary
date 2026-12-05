import { describe, expect, it } from 'vitest';
import type { Bundle } from 'fhir/r4';
import { exportJson, formatRawJson } from './json.ts';
import { exportYaml, rawDecimalTag } from './yaml.ts';
import { parseText } from '../fhir/parse.ts';
import { exampleJson, IG_FIXTURES } from '../test-helpers.ts';

describe('lossless JSON and YAML export', () => {
	it('preserves exact FHIR decimal lexemes including trailing zeros and >17 significant digits', () => {
		const raw =
			'{"resourceType":"Bundle","entry":[{"resource":{"valueQuantity":{"value":0.12345678901234567890,"unit":"mmol/L"},"dose":1.2300,"sci":1.2300e-7,"empty":[],"obj":{},"escaped":"a\\"b\\\\c"}}]}';
		const formatted = formatRawJson(raw);
		expect(formatted).toContain('"value": 0.12345678901234567890');
		expect(formatted).toContain('"dose": 1.2300');
		expect(formatted).toContain('"sci": 1.2300e-7');
		expect(formatted).toContain('"empty": []');
		expect(formatted).toContain('"obj": {}');
		expect(formatted).toContain('"escaped": "a\\"b\\\\c"');
		expect(JSON.parse(formatted)).toEqual(JSON.parse(raw));

		const yaml = exportYaml(JSON.parse(raw), 'Not official FHIR', raw);
		expect(yaml).toContain('value: 0.12345678901234567890');
		expect(yaml).toContain('dose: 1.2300');
		expect(yaml).toContain('sci: 1.2300e-7');
		expect(parseText(yaml, { filename: 'x.yaml' }).data).toEqual(JSON.parse(raw));
	});

	it.each(IG_FIXTURES)('matches JSON.stringify structure on %s', (name) => {
		const source = exampleJson(name) as unknown as Bundle;
		const serialized = JSON.stringify(source);
		expect(exportJson(source, serialized)).toBe(`${JSON.stringify(source, null, 2)}\n`);
	});

	it('normalizes mixed whitespace in raw JSON and falls back cleanly without rawJson', () => {
		const formatted = formatRawJson(' \t\r\n{\r\n\t"a" : 1.00 , "b" : [ true , null ] }\r\n ');
		expect(formatted).toBe('{\n  "a": 1.00,\n  "b": [\n    true,\n    null\n  ]\n}\n');
		const bundle = { resourceType: 'Bundle', type: 'document' } as unknown as Bundle;
		expect(exportJson(bundle)).toBe(`${JSON.stringify(bundle, null, 2)}\n`);
		expect(exportYaml(bundle, 'Header')).toContain('resourceType: Bundle');
		expect(rawDecimalTag.resolve('1.23', () => {}, {})).toBe(1.23);
	});
});
