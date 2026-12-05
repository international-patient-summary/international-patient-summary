// The viewer against the real service and its database: CORS, token checks, the
// access policy, listing, and digits kept there and back (spec §6.8, §6.10).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { EXAMPLES_DIR, family, watchErrors } from '../e2e/helpers.ts';
import { ISSUER, SERVICE_DIR, SERVICE_URL } from './env.ts';

/** A real token for the service, under Axa's throwaway test key (service S-DEV-1). */
function token(access: 'read' | 'write' | 'admin'): string {
	return execFileSync(
		'cargo',
		['run', '--quiet', '--example', 'development_paseto', '--', 'token', 'e2e', access],
		{ cwd: SERVICE_DIR, encoding: 'utf8' }
	).trim();
}

/** Stand in for the identity provider only, and sign in with `accessToken`. */
async function signIn(page: Page, accessToken: string) {
	await page.route(`${ISSUER}/**`, async (route) => {
		const url = new URL(route.request().url());
		const headers = { 'access-control-allow-origin': route.request().headers().origin ?? '*' };
		if (url.pathname.endsWith('/.well-known/openid-configuration'))
			return route.fulfill({
				headers,
				json: {
					issuer: ISSUER,
					authorization_endpoint: `${ISSUER}/auth`,
					token_endpoint: `${ISSUER}/token`
				}
			});
		if (url.pathname.endsWith('/auth')) {
			const back = new URL(url.searchParams.get('redirect_uri')!);
			back.search = new URLSearchParams({
				code: 'code-1',
				state: url.searchParams.get('state')!
			}).toString();
			return route.fulfill({ status: 302, headers: { location: back.href } });
		}
		return route.fulfill({ headers, json: { access_token: accessToken, expires_in: 300 } });
	});
	await page.goto('/service/?lang=en-US');
	await page.getByRole('button', { name: 'Sign in' }).click();
}

const signedIn = (page: Page) =>
	expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

const example = (name: string) => readFileSync(join(EXAMPLES_DIR, `${name}.json`), 'utf8');

async function upload(page: Page, text: string) {
	await page
		.locator('.service-store input[type="file"]')
		.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
}

const rows = (page: Page) => page.locator('.tour-summaries .document-list-item');

test('stores, lists, opens with its digits, and deletes', async ({ page }) => {
	const errors = watchErrors(page);
	await signIn(page, token('admin'));
	await signedIn(page);
	await expect(page.getByText('The service holds no summaries you may see.')).toBeVisible();

	const name = family('IPS-examples-Bundle-01');
	const written = example('IPS-examples-Bundle-01').replace(/("value"\s*:\s*)7\.5(?!\d)/, '$17.50');
	expect(written).toContain('7.50');
	await upload(page, written);
	const item = rows(page).filter({ hasText: name });
	await expect(item).toHaveCount(1);

	await item.getByRole('button', { name: /^Open/ }).click();
	await expect(page.locator('.patient-banner')).toContainText(name);
	await expect(page.locator('.viewer-main')).toContainText('7.50');

	await page.getByRole('button', { name: 'Back to the stored summaries' }).click();
	await item.getByRole('button', { name: 'Delete' }).click();
	await item.getByRole('button', { name: 'Confirm delete' }).click();
	await expect(page.getByText('The service holds no summaries you may see.')).toBeVisible();
	expect(errors).toEqual([]);
});

test('a reader may list but not store', async ({ page }) => {
	await signIn(page, token('read'));
	await signedIn(page);
	const answered = page.waitForResponse(
		(r) => r.url().startsWith(SERVICE_URL) && r.request().method() === 'POST'
	);
	await upload(page, example('bundle-minimal'));
	expect((await answered).status()).toBe(403);
	await expect(page.locator('.tour-error')).toBeVisible();
	await expect(rows(page)).toHaveCount(0);
});

test('a token the service did not issue is refused and ends the session', async ({ page }) => {
	const answered = page.waitForResponse(
		(r) => r.url().startsWith(SERVICE_URL) && r.request().method() === 'GET'
	);
	await signIn(page, 'v4.public.not-a-token');
	expect((await answered).status()).toBe(401);
	await expect(page.locator('.tour-error')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
