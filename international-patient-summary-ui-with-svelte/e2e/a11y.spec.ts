import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { FIXTURES, openExample, themeSettled } from './helpers.ts';

const THEMES = ['light', 'dark'];

for (const theme of THEMES) {
	test.describe(`axe, ${theme} theme`, () => {
		test.beforeEach(async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('international-patient-summary-ui.theme', t),
				theme
			);
		});

		for (const path of [
			'/?lang=en-US',
			'/examples/?lang=en-US',
			'/tour/?lang=en-US',
			'/service/?lang=en-US'
		])
			test(`route ${path}`, async ({ page }) => {
				await page.goto(path);
				await page.locator('h1').waitFor();
				await themeSettled(page, theme);
				const results = await new AxeBuilder({ page })
					.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
					.analyze();
				expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
			});

		for (const name of FIXTURES)
			test(`fixture ${name}`, async ({ page }) => {
				await openExample(page, name);
				await themeSettled(page, theme);
				const results = await new AxeBuilder({ page })
					.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
					.analyze();
				expect(
					results.violations.map(
						(v) => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.failureSummary?.slice(0, 160)}`
					)
				).toEqual([]);
			});
	});
}

test.describe('axe, every locale', () => {
	// en-US is already scanned in both light and dark themes above.
	test.beforeEach(async ({ page }) => {
		await page.addInitScript(() =>
			localStorage.setItem('international-patient-summary-ui.theme', 'light')
		);
	});

	for (const lang of ['cy-001', 'en-GB', 'zh-CN'])
		for (const name of FIXTURES)
			test(`${lang} ${name}`, async ({ page }) => {
				await openExample(page, name, lang);
				const results = await new AxeBuilder({ page })
					.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
					.analyze();
				expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
			});
});

test('each page sets its own title, however it is reached (spec §7)', async ({ page }) => {
	const app = 'International Patient Summary viewer';
	await page.goto('/?lang=en-US');
	await expect(page).toHaveTitle(app);
	const nav = page.locator('.site-nav');
	for (const [name, heading] of [
		['Examples', 'Example documents'],
		['Tour', 'Tour'],
		['Service', 'Service']
	]) {
		await nav.getByRole('link', { name }).click();
		await expect(page).toHaveTitle(`${heading} — ${app}`);
		await nav.getByRole('link', { name: 'Home' }).click();
		await expect(page).toHaveTitle(app);
		await expect(page.locator('#svelte-announcer')).toHaveText(app);
	}
});
