// The tour session (spec §6.8): only the tour key signs in; the service is
// seeded from the bundled examples; sign-out forgets everything.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLES } from './examples.ts';
import { TourService } from './service/tour-service.ts';
import { viewer } from './state.svelte.ts';
import { tour, TOUR_KEY } from './tour.svelte.ts';

const EXAMPLES_DIR = join(import.meta.dirname, '..', '..', 'static', 'examples');
const href = (id: string) => `/examples/${id}.json`;
const fetchExamples = vi.fn(async (url: string | URL | Request) => {
	const name = String(url).split('/').pop() ?? '';
	return new Response(readFileSync(join(EXAMPLES_DIR, name), 'utf8'), { status: 200 });
}) as unknown as typeof fetch;

afterEach(() => tour.signOut());

describe('tour session', () => {
	it('refuses any key but the tour key', async () => {
		expect(await tour.signIn('another', href, fetchExamples)).toBe(false);
		expect(tour.error).toBe('signIn');
		expect(tour.step).toBe('signIn');
	});

	it('signs in with the tour key, seeded with every example', async () => {
		expect(await tour.signIn(' example ', href, fetchExamples)).toBe(true);
		expect(tour.signedIn).toBe(true);
		expect(tour.step).toBe('summaries');
		expect(tour.summaries).toHaveLength(EXAMPLES.length);
	});

	it('opens a summary in the viewer, deletes one, and forgets all on sign-out', async () => {
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		await tour.open(tour.summaries[0]);
		expect(tour.step).toBe('view');
		expect(viewer.loaded?.source.kind).toBe('tour');
		viewer.clear();
		await tour.remove(tour.summaries[0].id);
		expect(tour.summaries).toHaveLength(EXAMPLES.length - 1);
		tour.signOut();
		expect(tour.signedIn).toBe(false);
		expect(tour.summaries).toEqual([]);
		expect(viewer.doc).toBeUndefined();
	});

	it('reports a summary that is gone', async () => {
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		const [first] = tour.summaries;
		await tour.remove(first.id);
		await tour.open(first);
		expect(tour.error).toBe('notFound');
	});

	it('moves from sign-in to the list to the viewer', async () => {
		expect(tour.step).toBe('signIn');
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		expect(tour.step).toBe('summaries');
		await tour.open(tour.summaries[0]);
		expect(tour.step).toBe('view');
	});

	it('ignores a failed example request after sign-out or a new sign-in', async () => {
		const first = Promise.withResolvers<Response>();
		const loading = tour.signIn(TOUR_KEY, href, () => first.promise);
		tour.signOut();
		expect(tour.busy).toBe(false);
		const next = Promise.withResolvers<Response>();
		const replacement = tour.signIn(TOUR_KEY, href, () => next.promise);
		first.reject(new Error('offline'));
		await loading;
		expect(tour.error).toBeUndefined();
		expect(tour.busy).toBe(true);
		tour.signOut();
		next.resolve(new Response('', { status: 500 }));
		await replacement;
		expect(tour.error).toBeUndefined();
		expect(tour.busy).toBe(false);
	});

	it('ignores a pending list when the tour is reset', async () => {
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		const waiting = Promise.withResolvers<void>();
		const pending = Promise.withResolvers<[]>();
		const list = vi.spyOn(TourService.prototype, 'list').mockImplementationOnce(() => {
			waiting.resolve();
			return pending.promise;
		});
		try {
			const removing = tour.remove(tour.summaries[0].id);
			await waiting.promise;
			await tour.reset(href, fetchExamples);
			pending.resolve([]);
			await removing;
			expect(tour.summaries).toHaveLength(EXAMPLES.length);
		} finally {
			list.mockRestore();
		}
	});

	it('stops seeding on sign-out and discards any pending open', async () => {
		const pending = vi.fn(fetchExamples);
		const loading = tour.signIn(TOUR_KEY, href, pending);
		tour.signOut();
		await loading;
		expect(pending).toHaveBeenCalledTimes(1);
		expect(tour.summaries).toEqual([]);

		await tour.signIn(TOUR_KEY, href, fetchExamples);
		const opening = tour.open(tour.summaries[0]);
		tour.signOut();
		await opening;
		expect(viewer.doc).toBeUndefined();
		expect(tour.summaries).toEqual([]);
	});

	it('says the service failed when an example cannot be fetched', async () => {
		const failing = vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch;
		await tour.signIn(TOUR_KEY, href, failing);
		expect(tour.error).toBe('service');
	});

	it('says the service failed when asked to open while signed out', async () => {
		await tour.open({ id: 'x' } as (typeof tour.summaries)[number]);
		expect(tour.error).toBe('service');
		expect(viewer.doc).toBeUndefined();
	});

	it('names an opened summary by its id when it has no title', async () => {
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		const [first] = tour.summaries;
		await tour.open({ ...first, title: undefined });
		expect(viewer.loaded?.source).toEqual({ kind: 'tour', name: first.id });
	});

	it('does not treat a Home or service document as a tour document', async () => {
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		const minimal = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'bundle-minimal.json'), 'utf8'));
		viewer.open({ data: minimal, format: 'json', source: { kind: 'file', name: 'real.json' } });
		expect(tour.step).toBe('summaries');
		await tour.signIn(TOUR_KEY, href, fetchExamples);
		expect(viewer.doc).toBeDefined();
		expect(viewer.loaded?.source.kind).toBe('file');
	});
});
