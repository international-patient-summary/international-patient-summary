// The service page (spec §6.10): sign in with the access key, store, list, open,
// delete and sign out, against a stand-in service (the build's
// VITE_IPS_SERVICE_URL points at it; playwright.config.ts).
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { join } from 'node:path';
import { EXAMPLES_DIR, family, watchErrors } from './helpers.ts';

const SERVICE = 'https://ips.test';
const KEY = `ips_${'a'.repeat(32)}_${'b'.repeat(62)}`;

const cors = (origin: string) => ({
	'access-control-allow-origin': origin,
	'access-control-allow-headers': 'authorization, content-type, accept',
	'access-control-allow-methods': 'GET, POST, DELETE'
});

/** Stand in for the service; answer what the tab asks, and record it. */
async function standIns(page: Page) {
	const rows = new Map<string, Record<string, unknown>>();
	const seen = { authorizations: [] as (string | null)[] };
	let next = 1;
	await page.route(`${SERVICE}/**`, async (route: Route) => {
		const request = route.request();
		const origin = request.headers().origin ?? '*';
		if (request.method() === 'OPTIONS')
			return route.fulfill({ status: 204, headers: cors(origin) });
		seen.authorizations.push(request.headers().authorization ?? null);
		const url = new URL(request.url());
		if (request.headers().authorization !== `Bearer ${KEY}`)
			return route.fulfill({ status: 401, json: { code: 'unauthorized' }, headers: cors(origin) });
		const id = url.pathname.split('/')[3];
		const headers = cors(origin);
		if (request.method() === 'POST') {
			const newId = `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
			rows.set(newId, { ...request.postDataJSON(), id: newId });
			return route.fulfill({ status: 201, json: rows.get(newId), headers });
		}
		if (request.method() === 'DELETE') {
			rows.delete(id);
			return route.fulfill({ status: 204, headers });
		}
		if (id) return route.fulfill({ json: rows.get(id), headers });
		return route.fulfill({
			json: {
				resourceType: 'Bundle',
				type: 'searchset',
				entry: [...rows.values()].reverse().map((resource) => ({ resource }))
			},
			headers
		});
	});
	return { rows, seen };
}

async function signIn(page: Page, key = KEY) {
	await page.getByLabel('Access key').fill(key);
	await page.getByRole('button', { name: 'Sign in' }).click();
}

const signedIn = (page: Page) =>
	expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

test.describe('service', () => {
	test('signs in with the key, stores, lists, opens, deletes and signs out', async ({ page }) => {
		const errors = watchErrors(page);
		const { rows, seen } = await standIns(page);
		const allowed = new Set(['http://localhost:4179', SERVICE]);
		const offsite: string[] = [];
		page.on('request', (r) => {
			if (!allowed.has(new URL(r.url()).origin)) offsite.push(r.url());
		});

		await page.goto('/?lang=en-US');
		await page.locator('.site-nav').getByRole('link', { name: 'Service' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Service' })).toBeVisible();
		await signIn(page);
		await signedIn(page);
		// The key is in no address, and the field that held it is gone.
		expect(page.url()).not.toContain('ips_');
		await expect(page.getByLabel('Access key')).toHaveCount(0);

		await page
			.locator('.service-store input[type="file"]')
			.setInputFiles(join(EXAMPLES_DIR, 'IPS-examples-Bundle-01.json'));
		const name = family('IPS-examples-Bundle-01');
		const item = page.locator('.tour-summaries .document-list-item').filter({ hasText: name });
		await expect(item).toBeVisible();
		expect(rows.size).toBe(1);
		expect(seen.authorizations.every((a) => a === `Bearer ${KEY}`)).toBe(true);

		await item.getByRole('button', { name: 'Open' }).click();
		await expect(page.locator('.patient-banner')).toContainText(name);
		await page.getByRole('button', { name: 'Back to the stored summaries' }).click();
		await item.getByRole('button', { name: 'Delete' }).click();
		const confirm = item.getByRole('button', { name: new RegExp(`Confirm delete: .*${name}`) });
		await expect(confirm).toBeFocused();
		await item.getByRole('button', { name: 'Cancel' }).click();
		await expect(item.getByRole('button', { name: new RegExp(`^Delete .*${name}`) })).toBeFocused();
		await item.getByRole('button', { name: 'Delete' }).click();
		await confirm.click();
		await expect(page.getByText('The service holds no summaries.')).toBeVisible();
		await expect(page.locator('#service-summaries-heading')).toBeFocused();
		expect(rows.size).toBe(0);

		await page.getByRole('button', { name: 'Sign out' }).click();
		// Back to an empty field: the key was not kept.
		await expect(page.getByLabel('Access key')).toHaveValue('');
		const stored = await page.evaluate(() => ({
			local: Object.keys(localStorage).filter((k) => !/\.(locale|theme|text-size)$/.test(k)),
			session: Object.keys(sessionStorage).filter((k) => !k.startsWith('sveltekit:')),
			cookies: document.cookie
		}));
		expect(stored).toEqual({ local: [], session: [], cookies: '' });
		expect(offsite).toEqual([]);
		expect(errors).toEqual([]);
	});

	test('saves a document opened in the viewer to the service', async ({ page }) => {
		const { rows } = await standIns(page);
		await page.goto('/service/?lang=en-US');
		await signIn(page);
		await signedIn(page);
		// Within the app, so the session (in memory) is kept.
		await page.locator('.site-nav').getByRole('link', { name: 'Home' }).click();
		// The Service page has a file button too: wait for Home's.
		await expect(page.getByRole('tab', { name: 'File' })).toBeVisible();
		const chooser = page.waitForEvent('filechooser');
		await page.locator('.file-upload button').click();
		await (await chooser).setFiles(join(EXAMPLES_DIR, 'bundle-minimal.json'));
		await page.locator('.patient-banner').waitFor();
		await page.getByRole('button', { name: 'Save to service' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Saved to the service.' })
		).toBeVisible();
		expect(rows.size).toBe(1);
		// The confirmation is that document's: another document starts without it.
		await page.getByRole('button', { name: 'Open another document' }).click();
		const again = page.waitForEvent('filechooser');
		await page.locator('.file-upload button').click();
		await (await again).setFiles(join(EXAMPLES_DIR, 'IPS-examples-Bundle-01.json'));
		await page.locator('.patient-banner').waitFor();
		await expect(page.getByText('Saved to the service.')).toHaveCount(0);
		await page.locator('.site-nav').getByRole('link', { name: 'Service' }).click();
		await expect(
			page
				.locator('.tour-summaries .document-list-item')
				.filter({ hasText: family('bundle-minimal') })
		).toBeVisible();
		// A document opened from the service is not offered for saving again.
		await page
			.locator('.tour-summaries .document-list-item')
			.getByRole('button', { name: 'Open' })
			.click();
		await expect(page.locator('.patient-banner')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Save to service' })).toHaveCount(0);
	});

	test('says why a stored summary did not open', async ({ page }) => {
		await standIns(page);
		await page.goto('/service/?lang=en-US');
		await signIn(page);
		await signedIn(page);
		const bundle = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'bundle-minimal.json'), 'utf8'));
		bundle.entry[0].resource.subject = { reference: 'urn:uuid:gone' };
		const chooser = page.waitForEvent('filechooser');
		await page.locator('.file-upload button').click();
		await (
			await chooser
		).setFiles({
			name: 'a.json',
			mimeType: 'application/json',
			buffer: Buffer.from(JSON.stringify(bundle))
		});
		await page.getByRole('button', { name: /^Open/ }).click();
		await expect(page.locator('.error-summary')).toBeVisible();
		await expect(page.locator('.patient-banner')).toHaveCount(0);
	});

	test('offers no saving when signed out', async ({ page }) => {
		await page.goto('/?lang=en-US');
		const chooser = page.waitForEvent('filechooser');
		await page.locator('.file-upload button').click();
		await (await chooser).setFiles(join(EXAMPLES_DIR, 'bundle-minimal.json'));
		await page.locator('.patient-banner').waitFor();
		await expect(page.getByRole('button', { name: 'Save to service' })).toHaveCount(0);
	});

	test('refuses a wrong key, stays signed out, and has no axe violations', async ({ page }) => {
		await standIns(page);
		await page.goto('/service/?lang=en-US');
		await signIn(page, `ips_${'c'.repeat(32)}_${'d'.repeat(62)}`);
		await expect(page.getByRole('alert')).toContainText('did not accept that key');
		await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze();
		expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
	});

	test('keeps a Home document across bad and good service sign-ins so it can be saved', async ({
		page
	}) => {
		const { rows } = await standIns(page);
		await page.goto('/?lang=en-US');
		const chooser = page.waitForEvent('filechooser');
		await page.locator('.file-upload button').click();
		await (await chooser).setFiles(join(EXAMPLES_DIR, 'bundle-minimal.json'));
		await page.locator('.patient-banner').waitFor();

		await page.locator('.site-nav').getByRole('link', { name: 'Service' }).click();
		await signIn(page, `ips_${'c'.repeat(32)}_${'d'.repeat(62)}`);
		await expect(page.getByRole('alert')).toContainText('did not accept that key');

		await page.locator('.site-nav').getByRole('link', { name: 'Home' }).click();
		await expect(page.locator('.patient-banner')).toContainText(family('bundle-minimal'));

		await page.locator('.site-nav').getByRole('link', { name: 'Service' }).click();
		await signIn(page, KEY);
		await signedIn(page);

		await page.locator('.site-nav').getByRole('link', { name: 'Home' }).click();
		await page.getByRole('button', { name: 'Save to service' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Saved to the service.' })
		).toBeVisible();
		expect(rows.size).toBe(1);
	});
});
