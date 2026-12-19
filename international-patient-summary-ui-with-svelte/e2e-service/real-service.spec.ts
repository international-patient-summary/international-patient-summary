// The viewer against the real service and its database: CORS, the access key,
// listing, and digits kept there and back (spec §6.8, §6.10).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { EXAMPLES_DIR, family, watchErrors } from '../e2e/helpers.ts';
import { KEY_FILE, SERVICE_DIR, SERVICE_URL } from './env.ts';

const currentKey = () => readFileSync(KEY_FILE, 'utf8').trim();

/** Replace the service's key, as its owner would (service S-AUTH-2). */
function replaceKey() {
	execFileSync('cargo', ['run', '--quiet', '--', 'task', 'key-new'], {
		cwd: SERVICE_DIR,
		env: { ...process.env, APP_ENV: 'test', DB_URL: process.env.IPS_E2E_DB_URL },
		stdio: ['ignore', 'ignore', 'inherit']
	});
}

async function signIn(page: Page, key: string) {
	await page.goto('/service/?lang=en-US');
	await page.getByLabel('Access key').fill(key);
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
	await signIn(page, currentKey());
	await signedIn(page);
	await expect(page.getByText('The service holds no summaries.')).toBeVisible();

	const name = family('IPS-examples-Bundle-01');
	const written = example('IPS-examples-Bundle-01')
		.replace(/("value"\s*:\s*)7\.5(?!\d)/, '$17.50')
		.replace(
			'"valueQuantity" :',
			'"referenceRange" : [{"low":{"value":1.20e3,"unit":"%"}}], "valueQuantity" :'
		);
	expect(written).toContain('7.50');
	expect(written).toContain('1.20e3');
	await upload(page, written);
	const item = rows(page).filter({ hasText: name });
	await expect(item).toHaveCount(1);

	await item.getByRole('button', { name: /^Open/ }).click();
	await expect(page.locator('.patient-banner')).toContainText(name);
	await expect(page.locator('.viewer-main')).toContainText('7.50');
	await expect(page.locator('.viewer-main')).toContainText('1.20e+3');

	for (const [format, token] of [
		['JSON', '1.20e+3'],
		['YAML', '1.20e+3'],
		['Markdown', '7.50']
	] as const) {
		await page.getByRole('radio', { name: format, exact: true }).check();
		const pending = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Download', exact: true }).click();
		const path = await (await pending).path();
		const exported = readFileSync(path, 'utf8');
		expect(exported).toContain(token);
		expect(exported).toContain('7.50');
	}

	// Edited patient details are saved as a copy; the stored summary stays (F-SIGN-7, F-EDIT-3).
	const copy = page.getByRole('button', { name: 'Save a copy to the service' });
	await expect(copy).toHaveCount(0);
	await page.getByRole('button', { name: 'Edit patient details' }).click();
	await page.getByRole('dialog').getByLabel('Family name').fill('Edited');
	await page.getByRole('button', { name: 'Done' }).click();
	// A clinical entry too: its mark is in the document, so the service keeps it (F-ENTRY-4).
	await page.locator('[data-section="allergies"] .edit-entry button').first().click();
	await page.getByRole('dialog').getByLabel('Criticality').selectOption('low');
	await page.getByRole('button', { name: 'Done' }).click();
	await copy.click();
	await expect(page.locator('.save-to-service')).toContainText('Saved to the service.');
	await page.getByRole('button', { name: 'Back to the stored summaries' }).click();
	await expect(item).toHaveCount(1);
	const edited = rows(page).filter({ hasText: 'Edited' });
	await edited.getByRole('button', { name: /^Open/ }).click();
	await expect(page.locator('.patient-name')).toContainText('Edited');
	await expect(page.locator('[data-section="allergies"]')).toContainText('Stated by the patient');
	await expect(page.locator('.viewer-main')).toContainText('7.50');
	await expect(page.locator('.viewer-main')).toContainText('1.20e+3');
	await page.getByRole('button', { name: 'Back to the stored summaries' }).click();
	await edited.getByRole('button', { name: 'Delete' }).click();
	await edited.getByRole('button', { name: 'Confirm delete' }).click();
	await expect(edited).toHaveCount(0);

	await item.getByRole('button', { name: 'Delete' }).click();
	await item.getByRole('button', { name: 'Confirm delete' }).click();
	await expect(page.getByText('The service holds no summaries.')).toBeVisible();
	expect(errors).toEqual([]);
});

test('a key the service did not make is refused', async ({ page }) => {
	const answered = page.waitForResponse(
		(r) => r.url().startsWith(SERVICE_URL) && r.request().method() === 'GET'
	);
	await signIn(page, `ips_${'0'.repeat(32)}_${'0'.repeat(62)}`);
	expect((await answered).status()).toBe(401);
	await expect(page.locator('.tour-error')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('replacing the key ends a session that used the old one', async ({ page }) => {
	await signIn(page, currentKey());
	await signedIn(page);
	replaceKey();
	await page.getByRole('button', { name: 'Refresh' }).click();
	await expect(page.locator('.tour-error')).toContainText('no longer accepts this key');
	await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
