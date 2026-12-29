// The session with the person's own service (spec §6.10), against a fake service.
import { beforeEach, describe, expect, it } from 'vitest';
import { errorKey, remote as shared, RemoteSession } from './remote.svelte.ts';
import { LoadError } from './fhir/parse.ts';
import { ServiceError } from './service/service.ts';
import { viewer } from './state.svelte.ts';
import { exampleJson } from './test-helpers.ts';

const SERVICE = 'http://localhost:1241';
const config = { serviceUrl: SERVICE };
const KEY = `ips_${'a'.repeat(32)}_${'b'.repeat(62)}`;
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A service in one fetch: it holds `rows` and lets in only `state.key`. */
function world() {
	const rows = new Map<string, Record<string, unknown>>();
	let next = 1;
	const state = {
		key: KEY,
		calls: 0,
		timeout: false,
		failList: false,
		revokeAfterPost: false,
		down: false
	};
	const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
		state.calls++;
		if (state.down) throw new TypeError('down');
		const url = new URL(String(input));
		const auth = new Headers(init.headers).get('authorization');
		if (url.origin !== SERVICE || auth !== `Bearer ${state.key}`)
			return json({ code: 'unauthorized' }, 401);
		const id = url.pathname.split('/')[3];
		const method = init.method ?? 'GET';
		if (method === 'POST') {
			const bundle = JSON.parse(String(init.body));
			if (bundle.type !== 'document')
				return json({ code: 'not_a_document', errors: [{ pointer: '#/type' }] }, 422);
			const newId = `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
			rows.set(newId, { ...bundle, id: newId });
			if (state.revokeAfterPost) state.key = 'revoked';
			return state.timeout ? json({}, 504) : json(rows.get(newId), 201);
		}
		if (method === 'DELETE') {
			const deleted = rows.delete(id);
			return state.timeout ? json({}, 504) : new Response(null, { status: deleted ? 204 : 404 });
		}
		if (id) return rows.has(id) ? json(rows.get(id)) : json({ code: 'not_found' }, 404);
		if (state.failList) return new Response('down', { status: 500 });
		return json({
			resourceType: 'Bundle',
			type: 'searchset',
			entry: [...rows.values()].reverse().map((resource) => ({ resource }))
		});
	}) as typeof globalThis.fetch;
	return { rows, state, fetch };
}

async function signedIn() {
	const w = world();
	const remote = new RemoteSession(config, w.fetch);
	await remote.signIn(KEY);
	return { ...w, remote };
}

const file = (body: unknown, name = 'ips.json') =>
	new File([typeof body === 'string' ? body : JSON.stringify(body)], name, {
		type: 'application/json'
	});

beforeEach(() => viewer.clear());

describe('RemoteSession', () => {
	it('signs in with the access key and lists what the service holds', async () => {
		const { remote } = await signedIn();
		expect(remote.signedIn).toBe(true);
		expect(remote.error).toBeUndefined();
		expect(remote.summaries).toEqual([]);
		expect(localStorage.length + sessionStorage.length).toBe(0);
	});

	it('accepts a key pasted with spaces around it', async () => {
		const remote = new RemoteSession(config, world().fetch);
		expect(await remote.signIn(`  ${KEY}\n`)).toBe(true);
	});

	it('sends nothing for text that is not shaped like a key', async () => {
		const w = world();
		const remote = new RemoteSession(config, w.fetch);
		expect(await remote.signIn('hunter2')).toBe(false);
		expect(remote.error).toBe('badKey');
		expect(w.state.calls).toBe(0);
	});

	it('stays signed out with a key the service refuses, or no service', async () => {
		const w = world();
		w.state.key = `${KEY}-another`;
		const remote = new RemoteSession(config, w.fetch);
		expect(await remote.signIn(KEY)).toBe(false);
		expect(remote.error).toBe('badKey');
		expect(remote.signedIn).toBe(false);
		w.state.down = true;
		expect(await remote.signIn(KEY)).toBe(false);
		expect(remote.error).toBe('unreachable');
		expect(remote.busy).toBe(false);
		const none = new RemoteSession(undefined, w.fetch);
		expect(await none.signIn(KEY)).toBe(false);
		await none.refresh();
		expect(none.error).toBe('expired');
	});

	it('stores a file, opens it in the viewer, and deletes it', async () => {
		const { remote, rows } = await signedIn();
		await remote.store(file(exampleJson('bundle-minimal')));
		expect(remote.error).toBeUndefined();
		expect(remote.summaries).toHaveLength(1);
		await remote.open(remote.summaries[0]);
		expect(viewer.doc).toBeDefined();
		expect(viewer.loaded?.source.kind).toBe('service');
		await remote.remove(remote.summaries[0].id);
		expect(rows.size).toBe(0);
		expect(remote.summaries).toEqual([]);
	});

	it('says why a stored summary did not open, and only on the service page', async () => {
		const { remote } = await signedIn();
		const unopenable = exampleJson('bundle-minimal') as {
			entry: { resource: { subject?: { reference: string } } }[];
		};
		unopenable.entry[0].resource.subject = { reference: 'urn:uuid:gone' };
		await remote.store(file(unopenable));
		await remote.open(remote.summaries[0]);
		expect(viewer.doc).toBeUndefined();
		expect(viewer.errors).toEqual([]);
		expect(remote.openErrors.map((e) => e.key)).toContain('checks.subjectUnresolved');
		await remote.refresh();
		expect(remote.openErrors).toEqual([]);
		await remote.open(remote.summaries[0]);
		remote.signOut();
		expect(remote.openErrors).toEqual([]);
	});

	it('keeps the Home document, edits included, when a stored summary cannot be shown', async () => {
		const { remote } = await signedIn();
		const unopenable = exampleJson('bundle-minimal') as {
			entry: { resource: { subject?: { reference: string } } }[];
		};
		unopenable.entry[0].resource.subject = { reference: 'urn:uuid:gone' };
		await remote.store(file(unopenable));
		viewer.open({
			data: exampleJson('bundle-minimal'),
			format: 'json',
			source: { kind: 'file', name: 'home.json' }
		});
		viewer.editPatient({ gender: 'other' });
		const home = viewer.doc;
		expect(home?.edited).toBe(true);
		await remote.open(remote.summaries[0]);
		expect(remote.openErrors.map((e) => e.key)).toContain('checks.subjectUnresolved');
		expect(viewer.doc).toBe(home);
		expect(viewer.loaded?.source.name).toBe('home.json');
	});

	it('never replaces a later document with a late answer', async () => {
		const w = world();
		let release: (() => void) | undefined;
		let hold = false;
		const slow = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (hold) await new Promise<void>((resolve) => (release = resolve));
			return w.fetch(input, init);
		}) as typeof globalThis.fetch;
		const remote = new RemoteSession(config, slow);
		await remote.signIn(KEY);
		await remote.store(file(exampleJson('bundle-minimal')));
		hold = true;
		const opening = remote.open(remote.summaries[0]);
		viewer.open({
			data: exampleJson('bundle-ips-all-sections'),
			format: 'json',
			source: { kind: 'file', name: 'later.json' }
		});
		const later = viewer.doc;
		await expect.poll(() => release).toBeDefined();
		release!();
		await opening;
		expect(viewer.doc).toBe(later);
		expect(viewer.loaded?.source.name).toBe('later.json');
		expect(remote.openErrors).toEqual([]);
	});

	it('says why a file was not stored', async () => {
		const { remote } = await signedIn();
		await remote.store(file({ resourceType: 'Bundle', type: 'collection' }));
		expect(remote.error).toBe('refused');
		await remote.store(file('{ not json', 'x.json'));
		expect(remote.error).toBe('unreadable');
	});

	it('ends the session when the key stops working', async () => {
		const { remote, state } = await signedIn();
		await remote.store(file(exampleJson('bundle-minimal')));
		await remote.open(remote.summaries[0]);
		state.key = 'replaced';
		await remote.refresh();
		expect(remote.error).toBe('expired');
		expect(remote.signedIn).toBe(false);
		expect(remote.summaries).toEqual([]);
		expect(viewer.doc).toBeUndefined();
	});

	it('saves the open document to the service, and says so for that document only', async () => {
		const { remote, rows } = await signedIn();
		const first = { data: exampleJson('bundle-minimal') };
		await remote.save(first);
		expect(remote.saveResult?.for.deref()).toBe(first);
		expect(remote.saveResult).toMatchObject({ id: [...rows.keys()][0], error: undefined });
		expect(remote.summaries).toHaveLength(1);
		const refused = { data: { resourceType: 'Bundle', type: 'collection' } };
		await remote.save(refused);
		expect(remote.saveResult?.for.deref()).toBe(refused);
		expect(remote.saveResult).toMatchObject({ id: undefined, error: 'refused' });
		// Said beside that document, never on the service page as well.
		expect(remote.error).toBeUndefined();
		remote.signOut();
		expect(remote.saveResult).toBeUndefined();
	});

	it('refreshes once after a write timeout without replaying it or promising success', async () => {
		const { remote, state, rows } = await signedIn();
		state.timeout = true;
		const data = exampleJson('bundle-minimal');
		await remote.save({ data });
		expect(remote.saveResult?.error).toBe('writeTimeout');
		expect(remote.summaries).toHaveLength(1);
		expect(rows.size).toBe(1);
		await remote.remove(remote.summaries[0].id);
		expect(remote.summaries).toHaveLength(0);
		expect(remote.error).toBe('writeTimeout');
		state.failList = true;
		await remote.store(file(data));
		expect(remote.error).toBe('writeTimeout');
		expect(state.calls).toBe(7);
		state.revokeAfterPost = true;
		await remote.store(file(data));
		expect(remote.signedIn).toBe(false);
		expect(remote.error).toBe('expired');
	});

	it('keeps committed stores and deletions when the follow-up list fails', async () => {
		const { remote, state, rows } = await signedIn();
		state.failList = true;
		await remote.store(file(exampleJson('bundle-minimal')));
		expect(remote.error).toBeUndefined();
		expect(remote.listNotice).toBe('storedRefreshFailed');
		expect(rows.size).toBe(1);
		const id = remote.summaries[0].id;
		await remote.remove(id);
		expect(rows.size).toBe(0);
		expect(remote.summaries).toEqual([]);
		expect(remote.error).toBeUndefined();
		expect(remote.listNotice).toBe('deletedRefreshFailed');
		state.failList = false;
		await remote.refresh();
		expect(remote.listNotice).toBeUndefined();
	});

	it('does not keep a strong document reference when a save finishes after closing', async () => {
		const { remote } = await signedIn();
		viewer.open({ data: exampleJson('bundle-minimal'), format: 'json', source: { kind: 'text' } });
		const loaded = viewer.loaded!;
		const pending = remote.save(loaded);
		viewer.clear();
		await pending;
		expect(viewer.loaded).toBeUndefined();
		expect(remote.saveResult?.for).toBeInstanceOf(WeakRef);
		expect(JSON.stringify(remote.saveResult)).not.toContain('resourceType');
	});

	it('marks a capped list on sign-in and refresh and clears the warning after a complete list', async () => {
		let capped = true;
		const remote = new RemoteSession(config, async () =>
			json({
				resourceType: 'Bundle',
				entry: [],
				link: capped ? [{ relation: 'next', url: '/fhir/Bundle?_cursor=1_a' }] : []
			})
		);
		expect(await remote.signIn(KEY)).toBe(true);
		expect(remote.listNotice).toBe('truncated');
		await remote.refresh();
		expect(remote.listNotice).toBe('truncated');
		capped = false;
		await remote.refresh();
		expect(remote.listNotice).toBeUndefined();
	});

	it('keeps the save confirmation if the list that follows fails', async () => {
		const { remote, state } = await signedIn();
		state.failList = true;
		await remote.save({ data: exampleJson('bundle-minimal') });
		expect(remote.signedIn).toBe(true);
		expect(remote.error).toBeUndefined();
		expect(remote.saveResult?.id).toBeTruthy();
		expect(remote.saveResult?.error).toBeUndefined();
	});

	it('ends the session on 401 after create while keeping the save confirmation', async () => {
		const { remote, state } = await signedIn();
		state.revokeAfterPost = true;
		const doc = { data: exampleJson('bundle-minimal') };
		await remote.save(doc);
		expect(remote.signedIn).toBe(false);
		expect(remote.summaries).toEqual([]);
		expect(remote.error).toBe('expired');
		expect(remote.saveResult?.for.deref()).toBe(doc);
		expect(remote.saveResult?.id).toBeTruthy();
		expect(remote.saveResult?.error).toBeUndefined();
	});

	it('keeps a Home document open when trying a bad or good key', async () => {
		const w = world();
		const remote = new RemoteSession(config, w.fetch);
		viewer.open({
			data: exampleJson('bundle-minimal'),
			format: 'json',
			source: { kind: 'file', name: 'home.json' }
		});
		expect(await remote.signIn('not-a-key')).toBe(false);
		expect(viewer.doc).toBeDefined();
		expect(remote.error).toBe('badKey');
		expect(await remote.signIn(KEY)).toBe(true);
		expect(viewer.doc).toBeDefined();
		expect(viewer.loaded?.source.kind).toBe('file');
	});

	it('signs out, forgetting the key, the list and the open document', async () => {
		const { remote, state } = await signedIn();
		await remote.store(file(exampleJson('bundle-minimal')));
		await remote.open(remote.summaries[0]);
		remote.signOut();
		expect(remote.signedIn).toBe(false);
		expect(remote.summaries).toEqual([]);
		expect(viewer.doc).toBeUndefined();
		const calls = state.calls;
		await remote.refresh();
		expect(state.calls).toBe(calls);
	});

	it('does not bring back a session signed out while the key was being checked', async () => {
		const w = world();
		const gate = Promise.withResolvers<void>();
		const remote = new RemoteSession(config, async (input, init) => {
			await gate.promise;
			return w.fetch(input, init);
		});
		const pending = remote.signIn(KEY);
		remote.signOut();
		gate.resolve();
		expect(await pending).toBe(false);
		expect(remote.signedIn).toBe(false);
	});

	// Each step at which a call may be waiting for the service when the person signs out.
	it.each<[string, number, (remote: RemoteSession, id: string) => Promise<unknown>]>([
		['the list', 1, (remote) => remote.refresh()],
		['a summary', 1, (remote) => remote.open(remote.summaries[0])],
		['a deletion', 1, (remote, id) => remote.remove(id)],
		['the list after a deletion', 2, (remote, id) => remote.remove(id)],
		['a file stored', 1, (remote) => remote.store(file(exampleJson('bundle-minimal')))],
		['the list after storing', 2, (remote) => remote.store(file(exampleJson('bundle-minimal')))],
		['a save', 1, (remote) => remote.save({ data: exampleJson('bundle-minimal') })],
		['the list after a save', 2, (remote) => remote.save({ data: exampleJson('bundle-minimal') })]
	])('forgets %s that comes after signing out', async (_, call, start) => {
		const w = world();
		const gate = Promise.withResolvers<void>();
		let until = Infinity;
		let held = false;
		const remote = new RemoteSession(config, async (input, init) => {
			if (--until === 0) {
				held = true;
				await gate.promise;
			}
			return w.fetch(input, init);
		});
		await remote.signIn(KEY);
		await remote.store(file(exampleJson('bundle-minimal')));
		until = call;
		const pending = start(remote, remote.summaries[0].id);
		await expect.poll(() => held).toBe(true);
		remote.signOut();
		gate.resolve();
		await pending;
		expect(remote.signedIn).toBe(false);
		expect(remote.summaries).toEqual([]);
		expect(remote.saveResult).toBeUndefined();
		expect(remote.error).toBeUndefined();
		expect(remote.busy).toBe(false);
		expect(viewer.doc).toBeUndefined();
	});

	it('sends no file still being read when the person signs out', async () => {
		const { remote, state } = await signedIn();
		const pending = remote.store(file(exampleJson('bundle-minimal')));
		const calls = state.calls;
		remote.signOut();
		await pending;
		expect(state.calls).toBe(calls);
		expect(remote.error).toBeUndefined();
	});

	it('says nothing of a call that fails after signing out', async () => {
		const w = world();
		const gate = Promise.withResolvers<void>();
		let hold = false;
		const remote = new RemoteSession(config, async (input, init) => {
			if (!hold) return w.fetch(input, init);
			await gate.promise;
			return new Response('down', { status: 500 });
		});
		await remote.signIn(KEY);
		hold = true;
		const pending = remote.refresh();
		remote.signOut();
		gate.resolve();
		await pending;
		expect(remote.error).toBeUndefined();
	});

	it('says nothing of a key refused after signing out', async () => {
		const gate = Promise.withResolvers<void>();
		const remote = new RemoteSession(config, async () => {
			await gate.promise;
			return json({ code: 'unauthorized' }, 401);
		});
		const pending = remote.signIn(KEY);
		remote.signOut();
		gate.resolve();
		expect(await pending).toBe(false);
		expect(remote.error).toBeUndefined();
	});

	it('starts signed out', () => {
		expect(shared.signedIn).toBe(false);
	});
});

describe('errorKey', () => {
	it.each([
		[new ServiceError(0, 'unreachable'), 'unreachable'],
		[new ServiceError(401, 'unauthorized'), 'expired'],
		[new ServiceError(403, 'forbidden'), 'forbidden'],
		[new ServiceError(404, 'not_found'), 'notFound'],
		[new ServiceError(413, 'too_large'), 'tooLarge'],
		[new ServiceError(415, 'media_type'), 'refused'],
		[new LoadError('tooLarge'), 'tooLarge'],
		[new ServiceError(500, 'x'), 'service'],
		[new LoadError('empty'), 'unreadable'],
		[new Error('x'), 'service']
	])('maps %o to %s', (error, key) => {
		expect(errorKey(error)).toBe(key);
	});
});
