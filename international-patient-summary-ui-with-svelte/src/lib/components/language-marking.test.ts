// The document's words carry its language, and each text its own direction; the
// interface's words inside them carry the interface's language (spec §4.3).
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, describe, expect, it } from 'vitest';
import Viewer from './Viewer.svelte';
import { sanitizeNarrative } from '../fhir/narrative.ts';
import { setupI18n } from '../i18n.ts';
import { exampleDoc } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

describe('an Arabic document in an English interface', () => {
	const language = (el: Element | null) => el?.closest('[lang]')?.getAttribute('lang');

	it('marks the clinical text Arabic, and the words around it English', () => {
		const doc = { ...exampleDoc('bundle-ips-all-sections'), language: 'ar' };
		const { container } = render(Viewer, { doc });
		const arabic = [
			'.patient-name',
			'.allergy-record-list-item-substance',
			'.narrative-body',
			'.results-table th[scope="row"] > span'
		];
		for (const selector of arabic) {
			const found = container.querySelector(selector);
			expect(found, selector).not.toBeNull();
			expect(language(found), selector).toBe('ar');
		}
		// Never a right-to-left whole: that would write "+44" as "44+" in English text.
		expect(container.querySelector('.patient-name')!.getAttribute('dir')).toBe('auto');
		for (const el of container.querySelectorAll('[dir]'))
			expect(el.getAttribute('dir')).toMatch(/^(auto|ltr)$/);
		for (const selector of ['.entry-codes .screen-reader-span', '.entry-source']) {
			const found = [...container.querySelectorAll(selector)];
			expect(found.length, selector).toBeGreaterThan(0);
			for (const el of found) expect(language(el), selector).toBe('en-US');
		}
	});

	it('says that a section is empty in the interface’s language', () => {
		const doc = { ...exampleDoc('bundle-no-info-required-sections'), language: 'ar' };
		const { container } = render(Viewer, { doc });
		const empty = [
			...container.querySelectorAll('.ips-section:not([data-state="known"]) :is(ul, ol)')
		].filter((el) => !el.closest('.narrative-body, .ips-section-absent-notes'));
		expect(empty.length).toBeGreaterThan(0);
		for (const el of empty) expect(el.closest('[lang="ar"]')).toBeNull();
	});
});

it('keeps the direction a narrative gives its own text', () => {
	expect(sanitizeNarrative('<div><p dir="rtl" lang="ar">x</p></div>')).toContain('dir="rtl"');
});
