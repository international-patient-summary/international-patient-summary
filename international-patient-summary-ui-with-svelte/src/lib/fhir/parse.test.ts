import { describe, expect, it } from 'vitest';
import {
	LoadError,
	MAX_INPUT_BYTES,
	assertJsonCompatible,
	formatFromHint,
	parseText,
	positionAt
} from './parse.ts';
import { exampleText, fixtureText, IG_FIXTURES } from '../test-helpers.ts';

function error(fn: () => unknown): LoadError {
	try {
		fn();
	} catch (e) {
		if (e instanceof LoadError) return e;
		throw e;
	}
	throw new Error('expected a LoadError');
}

describe('parseText', () => {
	it.each(IG_FIXTURES)('reads %s as JSON and its YAML twin to a deep-equal object', (name) => {
		const json = parseText(exampleText(name), { filename: `${name}.json` });
		const yaml = parseText(exampleText(name, 'yaml'), { filename: `${name}.yaml` });
		expect(json.format).toBe('json');
		expect(yaml.format).toBe('yaml');
		expect(yaml.data).toEqual(json.data);
	});

	it('detects JSON then YAML when there is no hint', () => {
		expect(parseText('{"resourceType":"Bundle"}').format).toBe('json');
		expect(parseText('resourceType: Bundle\n').format).toBe('yaml');
	});

	it('uses the MIME type when there is no filename', () => {
		expect(formatFromHint({ mimeType: 'application/fhir+json; charset=utf-8' })).toBe('json');
		expect(formatFromHint({ mimeType: 'application/yaml' })).toBe('yaml');
	});

	it('reports a JSON syntax error with its line and column', () => {
		const e = error(() => parseText('{\n  "a": 1,\n  oops\n}', { filename: 'x.json' }));
		expect(e.key).toBe('invalidJson');
		expect(e.line).toBe(3);
	});

	it('keeps YAML 1.2 core schema values as FHIR JSON would', () => {
		const { data } = parseText(fixtureText('yaml-edge/coercions.yaml'), { filename: 'x.yaml' });
		expect(data).toEqual({
			resourceType: 'Bundle',
			flag: 'no',
			other: 'on',
			code: 123,
			version: 1.1,
			date: '2024-01-01'
		});
	});

	it.each([
		['yaml-edge/infinity.yaml', 'yamlNonFinite'],
		['yaml-edge/duplicate-key.yaml', 'yamlDuplicateKey'],
		['yaml-edge/multi-document.yaml', 'yamlMultiDocument'],
		['yaml-edge/alias-bomb.yaml', 'yamlAliasLimit'],
		['yaml-edge/custom-tag.yaml', 'yamlCustomTag']
	])('rejects %s (%s)', (file, key) => {
		expect(error(() => parseText(fixtureText(file), { filename: file })).key).toBe(key);
	});

	it('rejects empty and oversized input', () => {
		expect(error(() => parseText('   ')).key).toBe('empty');
		expect(error(() => parseText('x'.repeat(MAX_INPUT_BYTES + 1))).key).toBe('tooLarge');
	});

	it('rejects text that is neither JSON nor YAML', () => {
		expect(error(() => parseText('key: [unclosed')).key).toBe('notJsonOrYaml');
	});
});

describe('positionAt', () => {
	it('counts lines and columns from 1, and stops at the end of the text', () => {
		expect(positionAt('abc', 0)).toEqual({ line: 1, column: 1 });
		expect(positionAt('abc', 2)).toEqual({ line: 1, column: 3 });
		expect(positionAt('a\nbc\nd', 4)).toEqual({ line: 2, column: 3 });
		expect(positionAt('a\nbc\nd', 5)).toEqual({ line: 3, column: 1 });
		expect(positionAt('a\nbc\nd', 6)).toEqual({ line: 3, column: 2 });
		expect(positionAt('ab', 99)).toEqual({ line: 1, column: 3 });
	});
});

describe('parseText errors', () => {
	it('names JSON that ends too soon, with no position', () => {
		const e = error(() => parseText('{"a":', { filename: 'x.json' }));
		expect(e.key).toBe('invalidJson');
	});

	it('refuses YAML a FHIR document cannot hold', () => {
		expect(error(() => parseText('a: .inf\n', { filename: 'x.yaml' })).key).toBe('yamlNonFinite');
		expect(error(() => parseText('a: -.inf\n', { filename: 'x.yaml' })).key).toBe('yamlNonFinite');
		expect(error(() => parseText('a: .nan\n', { filename: 'x.yaml' })).key).toBe('yamlNonFinite');
	});

	it('names the root when the whole YAML document is not finite', () => {
		const e = error(() => parseText('.inf', { filename: 'x.yaml' }));
		expect(e.key).toBe('yamlNonFinite');
		expect(e.values).toEqual({ path: '/' });
	});

	it('treats a YAML stream of comments as empty', () => {
		expect(error(() => parseText('# only a comment\n', { filename: 'x.yaml' })).key).toBe('empty');
	});

	it('without a hint, keeps a YAML refusal more precise than "not JSON or YAML"', () => {
		const e = error(() => parseText('a: 1\na: 2\n'));
		expect(e.key).toBe('yamlDuplicateKey');
		expect(e.line).toBe(2);
	});

	it('without a hint, reads flow-style YAML that starts like JSON', () => {
		expect(parseText('{a: 1}')).toEqual({ data: { a: 1 }, format: 'yaml' });
		expect(error(() => parseText('{a: [}')).key).toBe('invalidJson');
	});

	it('refuses more aliases than the limit', () => {
		const anchors = Array.from({ length: 60 }, () => '*a').join(', ');
		const e = error(() => parseText(`base: &a [1]\nlist: [${anchors}]\n`, { filename: 'x.yaml' }));
		expect(e.key).toBe('yamlAliasLimit');
	});

	it('honors custom maxBytes and refuses deeply nested YAML or non-JSON types', () => {
		expect(error(() => parseText('{"a":1}', { filename: 'x.json' }, 4)).key).toBe('tooLarge');
		const deep = '['.repeat(140) + ']'.repeat(140);
		expect(error(() => parseText(deep, { filename: 'x.yaml' })).key).toBe('invalidYaml');
		expect(error(() => assertJsonCompatible(new Date())).key).toBe('yamlUnsupportedType');
		expect(error(() => assertJsonCompatible(new Map())).key).toBe('yamlUnsupportedType');
		expect(error(() => assertJsonCompatible(new Set())).key).toBe('yamlUnsupportedType');
		expect(error(() => assertJsonCompatible(1n)).key).toBe('yamlNonFinite');
	});

	it('checks YAML keys and values after resolving escapes, keeping literal backslashes and pairs', () => {
		const hint = { filename: 'summary.yaml' };
		for (const text of ['x: "\\uD800"', '"\\uDFFF": value', 'x: \ud800', 'x: &a [*a]'])
			expect(error(() => parseText(text, hint)).key).toBe('invalidYaml');
		expect(parseText('x: "\\uD83D\\uDE00"\ny: \\' + 'ud800', hint).data).toEqual({
			x: '😀',
			y: '\\ud800'
		});
		expect(error(() => parseText('{"x":"\ud800"}')).key).toBe('invalidJson');
	});

	it('counts empty YAML containers and scalar leaves consistently with JSON', () => {
		const hint = { filename: 'summary.yaml' };
		const nested = (depth: number, leaf: string) => '['.repeat(depth) + leaf + ']'.repeat(depth);
		expect(parseText(nested(127, '4.00'), hint).rawJson).toContain('4.00');
		for (const value of [nested(128, ''), nested(128, '0'), nested(3000, '0')])
			expect(error(() => parseText(value, hint)).key).toBe('invalidYaml');
	});

	it('keeps hexadecimal and octal integers exactly across the safe integer boundary', () => {
		const result = parseText(
			'small: 0x1fffffffffffff\nlarge: 0x20000000000001\noctal: 0o400000000000000001\n',
			{ filename: 'x.yaml' }
		);
		expect(result.rawJson).toBe(
			'{"small":9007199254740991,"large":9007199254740993,"octal":9007199254740993}'
		);
	});

	it('requires string keys even alongside preserved numbers', () => {
		expect(error(() => parseText('x: 4.00\n1: a', { filename: 'x.yaml' })).key).toBe('invalidYaml');
		expect(parseText('x: 4.00\n"1": a', { filename: 'x.yaml' }).rawJson).toContain('"1":"a"');
		expect(error(() => parseText('x: 4.00\ny: .inf', { filename: 'x.yaml' })).key).toBe(
			'yamlNonFinite'
		);
	});

	it('keeps trailing zeros and exponents from YAML decimals including leading zeros', () => {
		const yaml = [
			'resourceType: Bundle',
			'type: document',
			'leading: 04.00',
			'signed: -004.50',
			'plus: +04.00',
			'dotLead: .50',
			'dotTrail: 4.',
			'exp: 1e-21',
			'hex: 0x10'
		].join('\n');
		const parsed = parseText(yaml, { filename: 'decimals.yaml' });
		expect(parsed.rawJson).toBeDefined();
		const roundTripped = JSON.parse(parsed.rawJson!);
		expect(roundTripped).toEqual(parsed.data);
		expect(parsed.rawJson).toContain('"leading":4.00');
		expect(parsed.rawJson).toContain('"signed":-4.50');
		expect(parsed.rawJson).toContain('"plus":4.00');
		expect(parsed.rawJson).toContain('"dotLead":0.50');
		expect(parsed.rawJson).toContain('"dotTrail":4');
		expect(parsed.rawJson).toContain('"exp":1e-21');
		expect(parsed.rawJson).toContain('"hex":16');
	});
});
