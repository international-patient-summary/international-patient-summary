// What only a browser shows: where a visitor lands, and what they can read there.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { FAQ } from '../src/lib/faq.js';
import { STORAGE_PREFIX } from '../src/lib/site.js';

const saveLocale = (page, code) =>
	page.addInitScript(
		([key, value]) => localStorage.setItem(key, value),
		[`${STORAGE_PREFIX}.locale`, code]
	);

/** The heading is on screen, below the header that stays at the top. */
async function expectInView(page, selector) {
	await expect(page.locator(selector)).toBeInViewport({ ratio: 1 });
	await expect
		.poll(() =>
			page.evaluate((s) => {
				const heading = document.querySelector(s).getBoundingClientRect().top;
				return heading >= document.querySelector('.site-header').getBoundingClientRect().bottom;
			}, selector)
		)
		.toBe(true);
}

test.describe('a first visit', () => {
	for (const [locale, code, dir] of [
		['fr-FR', 'fr-fr', 'ltr'],
		['ar', 'ar-001', 'rtl']
	]) {
		test.describe(locale, () => {
			test.use({ locale });
			test('goes from the home page to its own language', async ({ page }) => {
				await page.goto('/');
				await expect(page).toHaveURL(new RegExp(`/${code}/$`));
				await expect(page.locator('html')).toHaveAttribute('dir', dir);
				await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${locale}`, 'i'));
			});
		});
	}

	test('with a campaign tag is not a search', async ({ page }) => {
		await page.goto('/?utm_source=newsletter');
		await expect(page).toHaveURL(/\/en-gb\/$/);
	});
});

for (const [width, size] of [
	[375, 'normal'],
	[800, 'normal'],
	[1280, 'normal'],
	[1280, 'largest']
]) {
	test(`a section link opens at its section: ${width} pixels, ${size} text`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await saveLocale(page, 'en-001');
		await page.addInitScript(
			([key, value]) => localStorage.setItem(key, value),
			[`${STORAGE_PREFIX}.text-size`, size]
		);
		await page.goto('/en-001/');
		await expect(page.locator('html')).toHaveAttribute('data-text-size', size);
		await page.locator('.topic-contents a[href="#when-to-use-the-ips"]').click();
		await expect(page).toHaveURL(/\/en-001\/#when-to-use-the-ips$/);
		await expectInView(page, '#when-to-use-the-ips');
	});
}

test('a link from elsewhere opens at its section', async ({ page }) => {
	await saveLocale(page, 'en-001');
	await page.goto('/en-001/#when-to-use-the-ips');
	await page.waitForLoadState('networkidle');
	await expect(page).toHaveURL(/\/en-001\/#when-to-use-the-ips$/);
	await expectInView(page, '#when-to-use-the-ips');
});

test('a header that stays at the top is one row, in every language', async ({ page }) => {
	await page.setViewportSize({ width: 1152, height: 900 });
	const tall = [];
	for (const code of [
		'en-001',
		'de-001',
		'fr-001',
		'ru-001',
		'ta-001',
		'el-001',
		'ar-001',
		'vi-001'
	]) {
		await page.goto(`/${code}/`);
		const { height, room } = await page.evaluate(() => {
			const probe = document.createElement('div');
			probe.style.height = 'var(--site-header-cover)';
			document.body.append(probe);
			return {
				height: document.querySelector('.site-header').getBoundingClientRect().height,
				room: probe.getBoundingClientRect().height
			};
		});
		if (height > room) tall.push(`${code}: ${height} of ${room}`);
	}
	expect(tall).toEqual([]);
});

test('About is English, whatever language is saved, and answers the questions it marks up', async ({
	page
}) => {
	await saveLocale(page, 'ar-001');
	await page.goto('/about/#faq');
	await page.waitForLoadState('networkidle');
	await expect(page).toHaveURL(/\/about\/#faq$/);
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
	await expectInView(page, '#faq');
	for (const { question, answer } of FAQ) {
		await expect(page.getByRole('heading', { name: question })).toBeVisible();
		await expect(page.getByText(answer)).toBeVisible();
	}
});

test('the home filename supports search and Arabic results read right to left', async ({
	page
}) => {
	await saveLocale(page, 'ar-001');
	await page.goto('/index.html?q=الملخص');
	const result = page.locator('.site-search-results li').first();
	await expect(result).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.locator('#site-search-input')).toHaveValue('الملخص');
	await expect(result).toHaveAttribute('lang', 'ar');
	await expect(result.locator('p')).toHaveCSS('direction', 'rtl');
	await expect(result.locator('.site-search-url')).toHaveCSS('direction', 'ltr');
});

test('a search finds the introduction', async ({ page }) => {
	await page.goto('/?q=allergies');
	await expect(page.locator('main a[href*="/en-"]').first()).toBeVisible();
});

for (const path of ['/about/', '/en-001/', '/ar-001/', '/?q=allergies']) {
	test(`${path} has no accessibility violations`, async ({ page }) => {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual(
			[]
		);
	});
}
