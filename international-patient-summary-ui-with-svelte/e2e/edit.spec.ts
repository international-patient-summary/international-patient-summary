// Editing the patient details (spec §6.11), in a real browser.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openExample, watchErrors } from './helpers.ts';

test('edits the patient details in memory, and exports them', async ({ page, baseURL }) => {
	const errors = watchErrors(page);
	await openExample(page, 'bundle-minimal');
	const requests: string[] = [];
	page.on('request', (r) => requests.push(r.url()));
	const edit = page.getByRole('button', { name: 'Edit patient details' });
	await edit.click();
	const dialog = page.getByRole('dialog', { name: 'Edit patient details' });
	const given = dialog.getByLabel('Given names');
	await expect(given).toBeFocused();

	await dialog.getByLabel('Date of birth').fill('2025-02-30');
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog.getByLabel('Date of birth')).toBeFocused();
	await expect(dialog.getByLabel('Date of birth')).toHaveAccessibleDescription(/real date/);

	await dialog.getByLabel('Date of birth').fill('1973-06-02');
	await given.fill('Maria');
	await given.press('Enter');
	await expect(dialog).toHaveCount(0);
	await expect(edit).toBeFocused();
	await expect(page.locator('.patient-name')).toHaveText('Maria DeLarosa');
	await expect(page.locator('.edit-patient-notice')).toContainText('Edited here');

	await page.getByRole('radio', { name: 'JSON', exact: true }).check();
	const pending = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download', exact: true }).click();
	const text = readFileSync(await (await pending).path(), 'utf8');
	expect(text).toContain('"1973-06-02"');
	expect(text).toContain('"Maria"');

	expect(requests.filter((u) => !u.startsWith('blob:') && !u.startsWith(baseURL!))).toEqual([]);
	const kept = await page.evaluate(() =>
		JSON.stringify([{ ...localStorage }, { ...sessionStorage }])
	);
	expect(kept).not.toContain('Maria');

	// Printed, the summary says it was edited, without the button.
	await page.emulateMedia({ media: 'print' });
	await expect(edit).toBeHidden();
	await expect(page.locator('.edit-patient-notice')).toBeVisible();
	expect(errors).toEqual([]);
});

test('Escape closes the editor and keeps the document', async ({ page }) => {
	await openExample(page, 'bundle-minimal');
	await page.getByRole('button', { name: 'Edit patient details' }).click();
	await page.getByRole('dialog').getByLabel('Given names').fill('Maria');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.locator('.patient-name')).toContainText('Martha');
});

for (const [theme, lang] of [
	['light', 'cy-001'],
	['dark', 'en-US'],
	['light', 'zh-CN']
])
	test(`the editor passes axe and fits 320 px, ${theme} ${lang}`, async ({ page }) => {
		await page.addInitScript(
			(t) => localStorage.setItem('international-patient-summary-ui.theme', t),
			theme
		);
		await page.setViewportSize({ width: 320, height: 800 });
		await openExample(page, 'bundle-minimal', lang);
		await page.locator('.edit-patient button').click();
		const email = page.locator('.record-editor-input').last();
		await email.fill('nowhere');
		await page.locator('.record-editor-confirm').click();
		await expect(email).toHaveAttribute('aria-invalid', 'true');
		// The dialog fades in; its colours count once it has.
		await expect
			.poll(() =>
				page
					.locator('.record-editor-dialog')
					.evaluate((d) => d.getAnimations({ subtree: true }).length)
			)
			.toBe(0);
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
			.analyze();
		expect(
			results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.failureSummary}`)
		).toEqual([]);
		const overflow = await page
			.locator('.record-editor-dialog')
			.evaluate((d) =>
				Math.max(d.scrollWidth - d.clientWidth, d.getBoundingClientRect().right - 320)
			);
		expect(overflow).toBeLessThanOrEqual(1);
	});
