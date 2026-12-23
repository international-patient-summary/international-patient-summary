import { describe, expect, it, vi } from 'vitest';
import { loadExample, loadFile, loadText, loadUrl } from './load.ts';
import { LoadError, MAX_INPUT_BYTES } from './parse.ts';
import { exampleText } from '../test-helpers.ts';

async function rejection(p: Promise<unknown>): Promise<LoadError> {
	try {
		await p;
	} catch (e) {
		if (e instanceof LoadError) return e;
		throw e;
	}
	throw new Error('expected a LoadError');
}

describe('loaders', () => {
	it('loads a file by its extension', async () => {
		const file = new File([exampleText('bundle-minimal', 'yaml')], 'minimal.yaml', { type: '' });
		const result = await loadFile(file);
		expect(result.format).toBe('yaml');
		expect(result.source).toEqual({ kind: 'file', name: 'minimal.yaml' });
	});

	it('refuses a file that is not UTF-8 rather than damage its letters', async () => {
		const latin1 = new Uint8Array(
			[...'{"family":"Mu'].map((c) => c.charCodeAt(0)).concat(0xf1, 0x22, 0x7d)
		);
		expect((await rejection(loadFile(new File([latin1], 'x.json')))).key).toBe('notJsonOrYaml');
		const marked = new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]);
		expect((await loadFile(new File([marked], 'x.json'))).data).toEqual({});
	});

	it('rejects a file over the size limit before reading it', async () => {
		const file = new File(['{}'], 'x.json');
		expect((await rejection(loadFile(file, 1))).key).toBe('tooLarge');
	});

	it('loads pasted text', () => {
		expect(loadText(exampleText('bundle-minimal')).format).toBe('json');
	});

	it('fetches https URLs only', async () => {
		expect((await rejection(loadUrl('http://example.org/x.json'))).key).toBe('urlNotHttps');
		expect((await rejection(loadUrl('not a url'))).key).toBe('urlInvalid');
	});

	it('allows plain HTTP only for literal loopback hosts when development opts in', async () => {
		const ok = vi.fn(async () => new Response(exampleText('bundle-minimal')));
		for (const host of ['localhost', '127.0.0.1']) {
			const result = await loadUrl(`http://${host}:1241/fhir/Bundle/id`, ok, MAX_INPUT_BYTES, true);
			expect(result.source.name).toBe(`http://${host}:1241/fhir/Bundle/id`);
		}
		expect((await rejection(loadUrl('http://localhost/x', ok))).key).toBe('urlNotHttps');
		expect((await rejection(loadUrl('http://example.org/x', ok, MAX_INPUT_BYTES, true))).key).toBe(
			'urlNotHttps'
		);
	});

	it('explains a network or CORS failure in plain language', async () => {
		const failing = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
		const e = await rejection(loadUrl('https://example.org/ips.json', failing));
		expect(e.key).toBe('urlNetwork');
		expect(e.values.host).toBe('example.org');
	});

	it('reports an HTTP error status', async () => {
		const notFound = (() => Promise.resolve(new Response('no', { status: 404 }))) as typeof fetch;
		expect((await rejection(loadUrl('https://example.org/ips.json', notFound))).values.status).toBe(
			404
		);
	});

	it('parses a fetched document by its content type', async () => {
		const ok = (() =>
			Promise.resolve(
				new Response(exampleText('bundle-minimal'), {
					headers: { 'content-type': 'application/fhir+json' }
				})
			)) as typeof fetch;
		const result = await loadUrl('https://example.org/ips', ok);
		expect(result.format).toBe('json');
		expect(result.source.kind).toBe('url');
	});

	it('refuses a non-success status and a declared size over the limit', async () => {
		const status = vi.fn(async () => new Response('nope', { status: 404 }));
		expect((await rejection(loadUrl('https://example.org/x.json', status))).key).toBe('urlStatus');
		const big = vi.fn(
			async () => new Response('{}', { headers: { 'content-length': String(MAX_INPUT_BYTES + 1) } })
		);
		expect((await rejection(loadUrl('https://example.org/x.json', big))).key).toBe('tooLarge');
	});

	it('fetches a patient document without caching, credentials or a referrer', async () => {
		const fetchDocument = vi.fn(async () => new Response('{}'));
		await loadUrl('https://example.org/x.json', fetchDocument);
		expect(fetchDocument).toHaveBeenCalledWith(
			'https://example.org/x.json',
			expect.objectContaining({
				cache: 'no-store',
				credentials: 'omit',
				referrerPolicy: 'no-referrer'
			})
		);
	});

	it.each([undefined, '2'])(
		'enforces the streamed byte limit with Content-Length %s',
		async (length) => {
			const bytes = new TextEncoder().encode('{"name":"李"}');
			const limit = bytes.length;
			const headers = length ? { 'content-length': length } : undefined;
			// Split inside the three-byte character. An exact-limit document must decode intact.
			const chunks = [bytes.slice(0, 10), bytes.slice(10)];
			function response(parts: Uint8Array[]) {
				let read = 0;
				const cancel = vi.fn();
				const stream = new ReadableStream<Uint8Array>(
					{
						pull(controller) {
							if (read === parts.length) controller.close();
							else controller.enqueue(parts[read++]);
						},
						cancel
					},
					{ highWaterMark: 0 }
				);
				return { fetch: async () => new Response(stream, { headers }), cancel, read: () => read };
			}
			const exact = response(chunks);
			expect((await loadUrl('https://example.org/x.json', exact.fetch, limit)).data).toEqual({
				name: '李'
			});
			expect(exact.cancel).not.toHaveBeenCalled();

			const over = response([...chunks, Uint8Array.of(32), Uint8Array.of(32)]);
			const error = await rejection(loadUrl('https://example.org/x.json', over.fetch, limit));
			expect(error.key).toBe('tooLarge');
			expect(error.values).toMatchObject({ size: limit + 1, max: limit });
			expect(over.cancel).toHaveBeenCalledOnce();
			expect(over.read()).toBe(3);
		}
	);

	it('reports an interrupted response body as a network failure', async () => {
		const fetchDocument = async () =>
			new Response(
				new ReadableStream({
					pull(controller) {
						controller.error(new TypeError('connection lost'));
					}
				})
			);
		const error = await rejection(loadUrl('https://example.org/x.json', fetchDocument));
		expect(error.key).toBe('urlNetwork');
		expect(error.values.host).toBe('example.org');
	});

	it('rejects invalid UTF-8 bytes in a URL response without misreporting size', async () => {
		const invalid = async () => new Response(new Uint8Array([0xff, 0xfe, 0xfd]));
		const error = await rejection(loadUrl('https://example.org/bin.json', invalid, 3));
		expect(error.key).toBe('notJsonOrYaml');

		const truncatedUtf8 = async () => new Response(new Uint8Array([0xe2, 0x82]));
		const eofError = await rejection(loadUrl('https://example.org/eof.json', truncatedUtf8, 10));
		expect(eofError.key).toBe('notJsonOrYaml');
	});

	it('loads a bundled example from the app origin, and refuses one that is missing or unreachable', async () => {
		const ok = vi.fn(async () => new Response(exampleText('bundle-minimal')));
		const result = await loadExample('/examples/minimal.json', 'Minimal', ok);
		expect(result.source).toEqual({ kind: 'example', name: 'Minimal' });
		const missing = vi.fn(async () => new Response('', { status: 404 }));
		expect((await rejection(loadExample('/examples/x.json', 'X', missing))).key).toBe('urlStatus');
		const offline = vi.fn(async () => {
			throw new TypeError('offline');
		});
		expect((await rejection(loadExample('/examples/x.json', 'X', offline))).key).toBe('urlNetwork');
	});
});
