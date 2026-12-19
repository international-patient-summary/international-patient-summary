// Editing a clinical entry (spec §6.12), in a real browser.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openExample, watchErrors } from './helpers.ts';

const allergies = '[data-section="allergies"]';

test('edits an allergy: marked, noted, exported, and still marked when opened again', async ({
	page,
	baseURL
}) => {
	const errors = watchErrors(page);
	await openExample(page, 'bundle-minimal');
	const requests: string[] = [];
	page.on('request', (r) => requests.push(r.url()));
	const section = page.locator(allergies);
	await section
		.getByRole('button', { name: /^Edit / })
		.first()
		.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('textbox', { name: 'Substance' })).toBeFocused();
	await dialog.getByRole('textbox', { name: 'Substance' }).fill('Test resin');
	await dialog.getByLabel('Onset').fill('2025-02-30');
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog.getByLabel('Onset')).toBeFocused();
	await dialog.getByLabel('Onset').fill('2019');
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(section.getByRole('button', { name: /Test resin/ })).toBeFocused();
	await expect(section).toContainText('Stated by the patient');
	await expect(page.locator('.patient-banner')).toContainText('Test resin');
	await expect(page.locator('.patient-banner')).not.toContainText('penicillin');
	await expect(page.locator('.edit-patient-notice')).toContainText('Edited here');

	await page.getByRole('radio', { name: 'JSON', exact: true }).check();
	const pending = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download', exact: true }).click();
	const path = await (await pending).path();
	expect(readFileSync(path, 'utf8')).toContain('PATAST');
	expect(requests.filter((u) => !u.startsWith('blob:') && !u.startsWith(baseURL!))).toEqual([]);

	await page.emulateMedia({ media: 'print' });
	await expect(section.locator('.edit-entry').first()).toBeHidden();
	await page.emulateMedia({ media: 'screen' });

	await page.goto('/?lang=en-US');
	const chooser = page.waitForEvent('filechooser');
	await page.locator('.file-upload button').click();
	await (
		await chooser
	).setFiles({ name: 'a.json', mimeType: 'application/json', buffer: readFileSync(path) });
	await expect(section).toContainText('Stated by the patient');
	await section.locator('details.narrative summary').click();
	await expect(section.locator('.narrative-body')).toContainText(/changed to “\S*Test resin\S*”/);
	expect(errors).toEqual([]);
});

for (const [theme, lang] of [
	['light', 'cy-001'],
	['dark', 'en-US'],
	['light', 'zh-CN']
])
	test(`the entry editor passes axe and fits 320 px, ${theme} ${lang}`, async ({ page }) => {
		await page.addInitScript(
			(t) => localStorage.setItem('international-patient-summary-ui.theme', t),
			theme
		);
		await page.setViewportSize({ width: 320, height: 800 });
		await openExample(page, 'bundle-minimal', lang);
		await page.locator(`${allergies} .edit-entry button`).first().click();
		const name = page.locator('.record-editor-input').first();
		await name.fill('');
		await page.locator('.record-editor-confirm').click();
		await expect(name).toHaveAttribute('aria-invalid', 'true');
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
