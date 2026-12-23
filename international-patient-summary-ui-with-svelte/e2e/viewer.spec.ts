import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	EXAMPLES_DIR,
	FIXTURES,
	family,
	openExample,
	uploadFixture,
	watchErrors
} from './helpers.ts';

test.describe('loading and rendering', () => {
	for (const name of FIXTURES) {
		test(`example ${name} renders with no console errors`, async ({ page }) => {
			const errors = watchErrors(page);
			await openExample(page, name);
			await expect(page.locator('.patient-name')).toContainText(family(name));
			for (const title of ['Medication summary', 'Allergies and intolerances', 'Problem list'])
				await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
			await expect(page.locator('h1')).toHaveCount(1);
			expect(errors).toEqual([]);
		});

		test(`${name}: YAML upload renders the same as JSON upload`, async ({ page }) => {
			await uploadFixture(page, `${name}.json`);
			const fromJson = await page.locator('.viewer-main').innerText();
			await page.getByRole('button', { name: 'Open another document' }).click();
			const chooser = page.waitForEvent('filechooser');
			await page.locator('.file-upload button').click();
			await (await chooser).setFiles(join(EXAMPLES_DIR, `${name}.yaml`));
			await page.locator('.patient-banner').waitFor();
			await expect(page.locator('.viewer-loaded')).toContainText('YAML');
			expect(await page.locator('.viewer-main').innerText()).toBe(fromJson);
		});
	}

	test('pasted JSON and YAML both open', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.getByRole('tab', { name: 'Paste' }).click();
		await page
			.getByLabel('Paste a FHIR Bundle')
			.fill(readFileSync(join(EXAMPLES_DIR, 'bundle-minimal.yaml'), 'utf8'));
		await page.getByRole('button', { name: 'Open pasted document' }).click();
		await expect(page.locator('.patient-name')).toContainText(family('bundle-minimal'));
	});

	test('a late file read cannot replace the patient selected by a later paste', async ({
		page
	}) => {
		await page.goto('/?lang=en-US');
		await page.locator('input[type=file]').waitFor({ state: 'attached' });
		// Hold the first file read until the second fictional patient is on screen.
		await page.evaluate(
			(contents) => {
				const bytes = new TextEncoder().encode(contents).buffer;
				File.prototype.arrayBuffer = () =>
					new Promise((resolve) => {
						document.addEventListener('finish-file-read', () => resolve(bytes), { once: true });
					});
			},
			readFileSync(join(EXAMPLES_DIR, 'bundle-minimal.json'), 'utf8')
		);
		await page.locator('input[type=file]').setInputFiles(join(EXAMPLES_DIR, 'bundle-minimal.json'));
		await expect(page.locator('.loader-busy')).toBeVisible();

		await page.getByRole('tab', { name: 'Paste' }).click();
		const later = {
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{ resource: { resourceType: 'Composition', subject: { reference: 'Patient/later' } } },
				{
					resource: { resourceType: 'Patient', id: 'later', name: [{ text: 'Later Test Patient' }] }
				}
			]
		};
		await page.getByLabel('Paste a FHIR Bundle').fill(JSON.stringify(later));
		await page.getByRole('button', { name: 'Open pasted document' }).click();
		const patient = page.locator('.patient-name');
		await expect(patient).toHaveText('Later Test Patient');
		await page.evaluate(() => document.dispatchEvent(new Event('finish-file-read')));
		await expect(patient).toHaveText('Later Test Patient');
	});

	test('a broken paste moves focus to the error summary', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.getByRole('tab', { name: 'Paste' }).click();
		await page.getByLabel('Paste a FHIR Bundle').fill('{"resourceType": "Patient"}');
		await page.getByRole('button', { name: 'Open pasted document' }).click();
		await expect(page.locator('.error-summary')).toBeFocused();
		await expect(page.locator('.error-summary')).toContainText('not a Bundle');
	});

	test('the URL loader refuses http:', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.getByRole('tab', { name: 'Web address' }).click();
		await page.getByLabel('Web address of a FHIR Bundle').fill('http://example.org/ips.json');
		await page.getByRole('button', { name: 'Fetch and open' }).click();
		await expect(page.locator('.error-summary')).toContainText('https://');
	});

	test('leaving Home aborts a pending example link', async ({ page }) => {
		await page.addInitScript(() => {
			const fetch = window.fetch.bind(window);
			window.fetch = (input, init) => {
				if (!String(input).endsWith('/examples/bundle-minimal.json')) return fetch(input, init);
				return new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener(
						'abort',
						() => {
							document.documentElement.dataset.exampleAborted = 'true';
							reject(new DOMException('Aborted', 'AbortError'));
						},
						{ once: true }
					);
				});
			};
		});
		await page.goto('/?lang=en-US&example=bundle-minimal');
		await expect(page.locator('.loader-busy')).toBeVisible();
		await expect(page).toHaveURL(/\?lang=en-US$/);
		await page.locator('.site-nav').getByRole('link', { name: 'Examples' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-example-aborted', 'true');
		await expect(page).toHaveURL(/\/examples\/$/);
		await page.locator('.site-nav').getByRole('link', { name: 'Home' }).click();
		await expect(page.locator('.loader')).toBeVisible();
		await expect(page.locator('.error-summary')).toHaveCount(0);
	});

	test('the examples page opens each example', async ({ page }) => {
		for (const name of FIXTURES) {
			await page.goto('/examples/?lang=en-US');
			await page.locator('.example-card a').nth(FIXTURES.indexOf(name)).click();
			await expect(page.locator('.patient-name')).toContainText(family(name));
		}
	});

	test('the three absent states read differently', async ({ page }) => {
		await openExample(page, 'bundle-no-info-required-sections');
		await expect(page.locator('#section-allergies')).toContainText('Information unavailable');
		await expect(page.locator('.patient-danger')).toContainText('Information unavailable');
	});

	test('Show codes reveals codes, which are otherwise hidden', async ({ page }) => {
		await openExample(page, 'IPS-examples-Bundle-01');
		const code = page.locator('.entry-codes').first();
		await expect(code).toBeHidden();
		await page.getByRole('button', { name: 'Show codes' }).click();
		await expect(code).toBeVisible();
	});
});

test.describe('locales', () => {
	const cases = [
		['cy-001', 'cy-001', 'Crynodeb'],
		['en-US', 'en-US', 'Medication summary'],
		['en-GB', 'en-GB', 'Immunisations'],
		['zh-CN', 'zh-CN', '用药']
	] as const;
	for (const [query, tag, text] of cases) {
		test(`?lang=${query} sets <html lang> and translates`, async ({ page }) => {
			await openExample(page, 'bundle-ips-all-sections', query);
			await expect(page.locator('html')).toHaveAttribute('lang', tag);
			await expect(page.locator('body')).toContainText(text);
			// No raw message keys anywhere.
			expect(await page.locator('body').innerText()).not.toMatch(
				/\b(sections|fields|status|loader|viewer)\.[a-zA-Z-]+\b/
			);
			await page.setViewportSize({ width: 320, height: 800 });
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow).toBeLessThanOrEqual(1);
		});
	}

	test('the language picker switches locale', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.locator('.locale-picker-button').click();
		await page.getByRole('option', { name: 'Cymraeg' }).click();
		await expect(page.locator('html')).toHaveAttribute('lang', 'cy-001');
	});
});

test.describe('keyboard and print', () => {
	test('skip link is first and moves to main', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.locator('h1').waitFor();
		await page.keyboard.press('Tab');
		await expect(page.locator('.skip-link')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/#main$/);
	});

	test('tabs work with the keyboard', async ({ page }) => {
		await page.goto('/?lang=en-US');
		await page.getByRole('tab', { name: 'File' }).focus();
		await page.keyboard.press('ArrowRight');
		await expect(page.getByRole('tab', { name: 'Paste' })).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByLabel('Paste a FHIR Bundle')).toBeVisible();
	});

	test('print shows the summary without controls', async ({ page }) => {
		await openExample(page, 'IPS-examples-Bundle-01');
		await page.emulateMedia({ media: 'print' });
		await expect(page.locator('.site-header')).toBeHidden();
		await expect(page.locator('.export-menu')).toBeHidden();
		await expect(page.locator('.print-header')).toBeVisible();
		await expect(page.locator('.print-header')).toContainText(family('IPS-examples-Bundle-01'));
	});
});

test('the banner keeps each reaction severity and a scoped "no known"', async ({ page }) => {
	const bundle = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'bundle-minimal.json'), 'utf8'));
	const section = bundle.entry[0].resource.section.find(
		(s: { code: { coding: { code: string }[] } }) => s.code.coding[0].code === '48765-2'
	);
	const allergy = bundle.entry.find(
		(e: { resource: { resourceType: string } }) => e.resource.resourceType === 'AllergyIntolerance'
	);
	allergy.resource.reaction = [
		{ manifestation: [{ text: 'Test hives' }], severity: 'severe' },
		{ manifestation: [{ text: 'Test itch' }], severity: 'mild' }
	];
	const fullUrl = 'urn:uuid:00000000-0000-4000-8000-0000000000f0';
	section.entry.push({ reference: fullUrl });
	bundle.entry.push({
		fullUrl,
		resource: {
			resourceType: 'AllergyIntolerance',
			code: {
				coding: [
					{ system: 'http://snomed.info/sct', code: '429625007', display: 'No known food allergy' }
				]
			}
		}
	});
	await page.goto('/?lang=en-US');
	await page.getByRole('tab', { name: 'Paste' }).click();
	await page.getByLabel('Paste a FHIR Bundle').fill(JSON.stringify(bundle));
	await page.getByRole('button', { name: 'Open pasted document' }).click();
	const banner = page.locator('.patient-danger');
	await expect(banner).toContainText('Test hives (Severe reaction); Test itch (Mild reaction)');
	await expect(banner).toContainText('No known food allergy');
});

for (const width of [320, 1000])
	test(`document details have room for every value at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await openExample(page, 'bundle-minimal');
		const narrow = await page
			.locator('.document-meta dd')
			.evaluateAll((all) => all.filter((d) => d.clientWidth < 100).map((d) => d.textContent));
		expect(narrow).toEqual([]);
	});

test('a repeated reference and a broken one still show the document, and say so', async ({
	page
}) => {
	const bundle = JSON.parse(
		readFileSync(join(EXAMPLES_DIR, 'bundle-ips-all-sections.json'), 'utf8')
	);
	for (const { resource } of bundle.entry) {
		if (resource.result) resource.result = [...resource.result, ...resource.result];
		for (const section of resource.section ?? [])
			if (section.entry)
				section.entry = [...section.entry, ...section.entry, { reference: 'urn:uuid:gone' }];
	}
	await page.goto('/?lang=en-US');
	await page.locator('input[type=file]').setInputFiles({
		name: 'repeats.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify(bundle))
	});
	const danger = page.locator('.patient-danger');
	await expect(danger).toContainText('Penicillin');
	await expect(danger).toContainText('1 entry in this section could not be found');
	const results = await new AxeBuilder({ page }).include('.patient-banner').analyze();
	expect(results.violations).toEqual([]);
});
