// Each text of a document runs the way its own letters do (spec §4.3).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXAMPLES_DIR } from './helpers.ts';

test('Arabic runs from the right, and numbers and English beside it stay in order', async ({
	page
}) => {
	const doc = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'bundle-ips-all-sections.json'), 'utf8'));
	const arabic = '\u{62d}\u{633}\u{627}\u{633}\u{64a}\u{629}';
	for (const { resource } of doc.entry) {
		if (resource.resourceType === 'Composition') resource.language = 'ar';
		if (resource.resourceType === 'Patient') resource.name = [{ text: arabic }];
	}
	await page.goto('/');
	await page
		.locator('input[type=file]')
		.first()
		.setInputFiles({
			name: 'arabic.json',
			mimeType: 'application/json',
			buffer: Buffer.from(JSON.stringify(doc))
		});
	const direction = (selector: string) =>
		page
			.locator(selector)
			.first()
			.evaluate((el) => getComputedStyle(el).direction);
	await expect(page.locator('.patient-name')).toHaveAttribute('lang', 'ar');
	expect(await direction('.patient-name')).toBe('rtl');
	expect(await direction('.ips-section li')).toBe('ltr');
	const plain = await page
		.locator('.ips-section .record-title, .problem-record-list-item-condition')
		.first()
		.evaluate((el) => getComputedStyle(el).unicodeBidi);
	expect(plain).toBe('plaintext');
});
