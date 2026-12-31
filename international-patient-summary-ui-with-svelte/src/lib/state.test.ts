import { describe, expect, it } from 'vitest';
import { viewer } from './state.svelte.ts';
import type { LoadResult } from './fhir/load.ts';
import { LoadError } from './fhir/parse.ts';
import { exampleJson } from './test-helpers.ts';

describe('viewer state', () => {
	it('opens and clears a valid document', () => {
		expect(
			viewer.open({ data: exampleJson('bundle-minimal'), format: 'json', source: { kind: 'text' } })
		).toBe(true);
		expect(viewer.doc).toBeDefined();
		expect(viewer.errors).toEqual([]);
		viewer.clear();
		expect(viewer.doc).toBeUndefined();
		expect(viewer.loaded).toBeUndefined();
	});

	it('keeps original YAML array positions even when display rows ignore nulls', () => {
		const data = {
			...(exampleJson('bundle-minimal') as object),
			extension: [null, { url: 'urn:test' }]
		};
		expect(viewer.open({ data, format: 'yaml', source: { kind: 'text' } })).toBe(true);
		expect(JSON.parse(viewer.loaded!.rawJson!)).toEqual(data);
		viewer.clear();
	});

	it('a stale rejection leaves the newer import busy and its errors untouched', async () => {
		viewer.clear();
		const first = Promise.withResolvers<LoadResult>();
		const second = Promise.withResolvers<LoadResult>();
		const earlier = viewer.load(() => first.promise);
		const later = viewer.load(() => second.promise);

		first.reject(new LoadError('urlNetwork'));
		await earlier;
		expect(viewer.busy).toBe(true);
		expect(viewer.errors).toEqual([]);

		second.reject(new LoadError('empty'));
		await later;
		expect(viewer.busy).toBe(false);
		expect(viewer.errors[0].key).toBe('load.errors.empty');
		viewer.clear();
	});

	it('clearing the viewer aborts the read and ignores a later completion', async () => {
		const pending = Promise.withResolvers<LoadResult>();
		let signal: AbortSignal | undefined;
		const loading = viewer.load((current) => {
			signal = current;
			return pending.promise;
		});
		viewer.clear();
		expect(signal?.aborted).toBe(true);
		expect(viewer.busy).toBe(false);
		pending.resolve({
			data: exampleJson('bundle-minimal'),
			format: 'json',
			source: { kind: 'file' }
		});
		await loading;
		expect(viewer.doc).toBeUndefined();
		expect(viewer.loaded).toBeUndefined();
		expect(viewer.errors).toEqual([]);
	});

	it('turns document, load and unexpected failures into displayable errors', () => {
		expect(
			viewer.open({ data: { resourceType: 'Patient' }, format: 'json', source: { kind: 'text' } })
		).toBe(false);
		expect(viewer.errors[0].key).toBe('checks.notBundle');

		viewer.fail(new LoadError('invalidYaml', {}, { line: 3, column: 5 }, 'parser detail'));
		expect(viewer.errors[0]).toMatchObject({
			key: 'load.errors.invalidYaml',
			line: 3,
			column: 5
		});
		// A parser's message quotes the document; only the browser's network words are shown.
		expect(viewer.errors[0].detail).toBeUndefined();
		viewer.fail(new LoadError('urlNetwork', { host: 'h' }, undefined, 'Failed to fetch'));
		expect(viewer.errors[0].detail).toBe('Failed to fetch');

		viewer.fail(new Error('unexpected detail'));
		expect(viewer.errors).toEqual([{ key: 'load.errors.unreadable' }]);

		viewer.fail('a thrown string');
		expect(viewer.errors).toEqual([{ key: 'load.errors.unreadable' }]);

		viewer.fail(new LoadError('invalidJson'));
		expect(viewer.errors[0].detail).toBeUndefined();
	});
});
