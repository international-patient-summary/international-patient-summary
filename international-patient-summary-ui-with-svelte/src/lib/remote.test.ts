// The backend session (spec §6.10) against a fake provider and a fake service.
import { beforeEach, describe, expect, it } from 'vitest';
import { browserOidcDeps, errorKey, remote, RemoteSession } from './remote.svelte.ts';
import { LoadError } from './fhir/parse.ts';
import { OidcError, PENDING_KEY, type OidcDeps } from './service/oidc.ts';
import { ServiceError } from './service/service.ts';
import { viewer } from './state.svelte.ts';
import { exampleJson } from './test-helpers.ts';

const ISSUER = 'https://id.example/realms/ips';
const SERVICE = 'https://ips.example';
const REDIRECT = 'https://viewer.example/service/';
const config = { serviceUrl: SERVICE, issuer: ISSUER, clientId: 'ips-viewer' };
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A provider and a service in one fetch; the service holds `rows` and wants `token`. */
function world() {
	const rows = new Map<string, Record<string, unknown>>();
	let next = 1;
	const state = { token: 'tok', revoked: false, refreshes: 0, refuseRefresh: false };
	const storage = new Map<string, string>();
	const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/.well-known/openid-configuration'))
			return json({
				issuer: ISSUER,
				authorization_endpoint: `${ISSUER}/auth`,
				token_endpoint: `${ISSUER}/token`
			});
		if (url.href === `${ISSUER}/token`) {
			const form = new URLSearchParams(String(init.body));
			if (form.get('grant_type') === 'refresh_token') {
				state.refreshes++;
				if (state.refuseRefresh) return json({ error: 'invalid_grant' }, 400);
				state.token = `tok${state.refreshes + 1}`;
			}
			return json({ access_token: state.token, expires_in: 300, refresh_token: 'refresh' });
		}
		if (url.origin !== SERVICE) return new Response(null, { status: 404 });
		const auth = new Headers(init.headers).get('authorization');
		if (state.revoked || auth !== `Bearer ${state.token}`)
			return json({ code: 'unauthorized' }, 401);
		const id = url.pathname.split('/')[3];
		const method = init.method ?? 'GET';
		if (method === 'POST') {
			const bundle = JSON.parse(String(init.body));
			if (bundle.type !== 'document')
				return json({ code: 'not_a_document', errors: [{ pointer: '#/type' }] }, 422);
			const newId = `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
			rows.set(newId, { ...bundle, id: newId });
			return json(rows.get(newId), 201);
		}
		if (method === 'DELETE') return new Response(null, { status: rows.delete(id) ? 204 : 404 });
		if (id) return rows.has(id) ? json(rows.get(id)) : json({ code: 'not_found' }, 404);
		return json({
			resourceType: 'Bundle',
			type: 'searchset',
			entry: [...rows.values()].reverse().map((resource) => ({ resource }))
		});
	}) as typeof globalThis.fetch;
	const deps: OidcDeps = {
		fetch,
		storage: {
			getItem: (k) => storage.get(k) ?? null,
			setItem: (k, v) => void storage.set(k, v),
			removeItem: (k) => void storage.delete(k)
		},
		random: (bytes) => bytes.fill(7)
	};
	return { rows, state, storage, deps };
}

async function signedIn() {
	const w = world();
	const clock = { now: 0 };
	const remote = new RemoteSession(
		config,
		() => REDIRECT,
		() => w.deps
	);
	const href = new URL((await remote.signInHref())!);
	const back = new URL(`${REDIRECT}?code=c&state=${href.searchParams.get('state')}`);
	await remote.completeSignIn(back, () => clock.now);
	return { ...w, remote, clock };
}

const file = (body: unknown, name = 'ips.json') =>
	new File([typeof body === 'string' ? body : JSON.stringify(body)], name, {
		type: 'application/json'
	});

beforeEach(() => viewer.clear());

describe('RemoteSession', () => {
	it('signs in through the provider and lists what the service holds', async () => {
		const { remote, storage } = await signedIn();
		expect(remote.signedIn).toBe(true);
		expect(remote.error).toBeUndefined();
		expect(remote.summaries).toEqual([]);
		expect(storage.has(PENDING_KEY)).toBe(false);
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

	it('says why a file was not stored', async () => {
		const { remote } = await signedIn();
		await remote.store(file({ resourceType: 'Bundle', type: 'collection' }));
		expect(remote.error).toBe('refused');
		await remote.store(file('{ not json', 'x.json'));
		expect(remote.error).toBe('unreadable');
	});

	it('renews an expired token once, however many calls need it', async () => {
		const { remote, state, clock } = await signedIn();
		clock.now = 10 * 60_000;
		await Promise.all([remote.refresh(), remote.refresh(), remote.refresh()]);
		expect(state.refreshes).toBe(1);
		expect(remote.error).toBeUndefined();
		expect(remote.session?.accessToken).toBe('tok2');
		expect(remote.signedIn).toBe(true);
	});

	it('ends the session when the token cannot be renewed', async () => {
		const { remote, state, clock } = await signedIn();
		state.refuseRefresh = true;
		clock.now = 10 * 60_000;
		await remote.refresh();
		expect(remote.error).toBe('expired');
		expect(remote.signedIn).toBe(false);
	});

	it('ends the session when the service refuses the token', async () => {
		const { remote, state } = await signedIn();
		state.revoked = true;
		await remote.refresh();
		expect(remote.error).toBe('expired');
		expect(remote.signedIn).toBe(false);
	});

	it('reports a sign-in that returns with the wrong state, and needs a config', async () => {
		const w = world();
		const remote = new RemoteSession(
			config,
			() => REDIRECT,
			() => w.deps
		);
		await remote.signInHref();
		await remote.completeSignIn(new URL(`${REDIRECT}?code=c&state=forged`));
		expect(remote.signedIn).toBe(false);
		expect(remote.error).toBe('signInStale');
		const none = new RemoteSession(
			undefined,
			() => REDIRECT,
			() => w.deps
		);
		expect(await none.signInHref()).toBeUndefined();
		expect(none.error).toBe('signInFailed');
		await none.refresh();
		expect(none.error).toBe('expired');
	});

	it('saves the open document to the service, and says so for that document only', async () => {
		const { remote, rows } = await signedIn();
		const first = { data: exampleJson('bundle-minimal') };
		await remote.save(first);
		expect(remote.saveResult).toEqual({ for: first, id: [...rows.keys()][0], error: undefined });
		expect(remote.summaries).toHaveLength(1);
		const refused = { data: { resourceType: 'Bundle', type: 'collection' } };
		await remote.save(refused);
		expect(remote.saveResult).toEqual({ for: refused, id: undefined, error: 'refused' });
		remote.signOut();
		expect(remote.saveResult).toBeUndefined();
	});

	it('signs out everywhere: here at once, and at the provider when it can', async () => {
		const { remote } = await signedIn();
		expect(await remote.signOutEverywhere()).toBeUndefined(); // the fake provider has no endpoint
		expect(remote.signedIn).toBe(false);
		expect(await remote.signOutEverywhere()).toBeUndefined(); // already signed out
	});

	it('signs out, forgetting the token, the list and the open document', async () => {
		const { remote } = await signedIn();
		await remote.store(file(exampleJson('bundle-minimal')));
		await remote.open(remote.summaries[0]);
		remote.signOut();
		expect(remote.signedIn).toBe(false);
		expect(remote.summaries).toEqual([]);
		expect(viewer.doc).toBeUndefined();
	});

	it('does not resurrect a signed-out session when an in-flight renewal resolves', async () => {
		const gate = Promise.withResolvers<Response>();
		const w = world();
		const baseFetch = w.deps.fetch;
		const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (
				String(input) === `${ISSUER}/token` &&
				String(init?.body ?? '').includes('grant_type=refresh_token')
			) {
				return gate.promise;
			}
			return baseFetch(input, init);
		}) as typeof globalThis.fetch;
		const clock = { now: 0 };
		const remote = new RemoteSession(
			config,
			() => REDIRECT,
			() => ({ ...w.deps, fetch })
		);
		const href = new URL((await remote.signInHref())!);
		await remote.completeSignIn(
			new URL(`${REDIRECT}?code=c&state=${href.searchParams.get('state')}`),
			() => clock.now
		);
		clock.now = 10 * 60_000;
		const pending = remote.refresh();
		await Promise.resolve();
		remote.signOut();
		gate.resolve(json({ access_token: 'resurrected', expires_in: 300, refresh_token: 'r2' }));
		await pending;
		expect(remote.signedIn).toBe(false);
		expect(remote.session).toBeUndefined();
		expect(remote.summaries).toEqual([]);
	});

	it('keeps save confirmation if the follow-up list fails, and handles unconfigured sessions safely', async () => {
		const w = world();
		const baseFetch = w.deps.fetch;
		let failList = false;
		const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (failList && String(input).includes('/fhir/Bundle?_count=')) {
				return new Response('down', { status: 500 });
			}
			return baseFetch(input, init);
		}) as typeof globalThis.fetch;
		const session = new RemoteSession(
			config,
			() => REDIRECT,
			() => ({ ...w.deps, fetch })
		);
		const href = new URL((await session.signInHref())!);
		await session.completeSignIn(
			new URL(`${REDIRECT}?code=c&state=${href.searchParams.get('state')}`)
		);
		failList = true;
		const loaded = { data: exampleJson('bundle-minimal') };
		await session.save(loaded);
		expect(session.saveResult?.id).toBeTruthy();
		expect(session.saveResult?.error).toBeUndefined();

		const unconfigured = new RemoteSession(
			undefined,
			() => REDIRECT,
			() => w.deps
		);
		expect(await unconfigured.signInHref()).toBeUndefined();
		expect(unconfigured.error).toBe('signInFailed');
		expect(await unconfigured.signOutEverywhere()).toBeUndefined();
		expect(remote.redirectUri()).toMatch(/\/service\/$/);
		const deps = browserOidcDeps();
		expect(deps.storage).toBe(sessionStorage);
		expect(deps.random(new Uint8Array(8))).toHaveLength(8);
	});
});

describe('errorKey', () => {
	it.each([
		[new ServiceError(0, 'unreachable'), 'unreachable'],
		[new ServiceError(403, 'forbidden'), 'forbidden'],
		[new ServiceError(404, 'not_found'), 'notFound'],
		[new ServiceError(413, 'too_large'), 'refused'],
		[new ServiceError(500, 'x'), 'service'],
		[new OidcError('providerUnreachable'), 'providerUnreachable'],
		[new LoadError('empty'), 'unreadable'],
		[new Error('x'), 'service']
	])('maps %o to %s', (error, key) => {
		expect(errorKey(error)).toBe(key);
	});
});
