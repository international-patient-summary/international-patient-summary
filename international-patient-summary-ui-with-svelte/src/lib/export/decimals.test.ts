// F-EXP-1: a number keeps the digits it was written with, from either input
// format, through both data exports and to the service and back.
import { describe, expect, it, vi } from 'vitest';
import { parseText } from '../fhir/parse.ts';
import { HttpService } from '../service/http-service.ts';
import { exportJson } from './json.ts';
import { exportYaml } from './yaml.ts';

const DIGITS = ['1.2300', '0.12345678901234567890', '100', '-0.50', '1.5e3'];
const JSON_TEXT = `{"resourceType":"Bundle","id":"x","note":"1.0 \\" , 2.0","values":[${DIGITS.join(',')}]}`;
const YAML_TEXT = `resourceType: Bundle\nid: x\nvalues:\n${DIGITS.map((d) => `  - ${d}`).join('\n')}\n`;

const tokens = (text: string) =>
	DIGITS.filter((d) => new RegExp(`[ \\[,]${d}(?=[,\\]\\s]|$)`, 'm').test(text));

it('exports original digits without a reviver source argument', () => {
	const parse = JSON.parse;
	const shim = vi
		.spyOn(JSON, 'parse')
		.mockImplementation((text, reviver) =>
			parse(text, reviver && ((key, value) => reviver(key, value)))
		);
	try {
		const yaml = exportYaml({}, '', '{"value":4.00,"note":"\\u0023number:123"}');
		expect(yaml).toContain('value: 4.00');
		expect(yaml).toContain('#number:123');
	} finally {
		shim.mockRestore();
	}
});

describe.each([
	['JSON', JSON_TEXT, 'a.json'],
	['YAML', YAML_TEXT, 'a.yaml']
])('numbers loaded from %s', (_, text, filename) => {
	const parsed = parseText(text, { filename });

	it('keep their digits in the JSON and YAML exports', () => {
		expect(tokens(exportJson(parsed.data as never, parsed.rawJson))).toEqual(DIGITS);
		expect(tokens(exportYaml(parsed.data, 'c', parsed.rawJson))).toEqual(DIGITS);
	});

	it('keep their digits on the way to the service', async () => {
		const sent = vi.fn(async () => new Response('{"id":"x"}', { status: 201 }));
		const service = new HttpService({
			base: 'https://s.example',
			token: async () => 't',
			fetch: sent as unknown as typeof fetch
		});
		await service.create(parsed.data, parsed.rawJson);
		const [, init] = sent.mock.calls[0] as unknown as [URL, RequestInit];
		expect(tokens(String(init.body))).toEqual(DIGITS);
		expect(String(init.body)).not.toContain('\n');
	});
});

it('keeps the digits of what the service answers', async () => {
	const id = '00000000-0000-4000-8000-000000000000';
	const body = `{"id":"${id}","values":[${DIGITS.join(', ')}]}`;
	const service = new HttpService({
		base: 'https://s.example',
		token: async () => 't',
		fetch: (async () => new Response(body)) as typeof fetch
	});
	const found = await service.read(id);
	expect(tokens(exportJson(found.bundle as never, found.rawJson))).toEqual(DIGITS);
});

it('keeps no second copy of YAML that loses nothing', () => {
	expect(parseText('a: 1\nb: "1.50"\n', { filename: 'a.yaml' }).rawJson).toBeUndefined();
});

it('never turns a YAML string into a number', () => {
	const parsed = parseText('a: "1.50"\nb: 1.50\nc: &n 2.0\nd: *n\n', { filename: 'a.yaml' });
	expect(parsed.rawJson).toBe('{"a":"1.50","b":1.50,"c":2.0,"d":2.0}');
});
