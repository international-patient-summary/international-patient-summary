import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FhirResource } from 'fhir/r4';
import Timeline from './Timeline.svelte';
import { setupI18n } from '../../i18n.ts';
import { exampleDoc } from '../../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

describe('Timeline', () => {
	it('lists an entry twice when the section does', () => {
		const doc = exampleDoc('bundle-ips-all-sections');
		const procedures = doc.sections.find((s) => s.key === 'procedures')!;
		const section = { ...procedures, entries: [...procedures.entries, ...procedures.entries] };
		const { container } = render(Timeline, { section, doc, title: 'Procedures' });
		expect(container.querySelectorAll('.timeline-list-item').length).toBe(section.entries.length);
	});

	it('shows a date it cannot format, or that another kind of entry has, as written', () => {
		const doc = exampleDoc('bundle-ips-all-sections');
		const base = doc.sections.find((s) => s.key === 'procedures')!;
		const resources = [
			{ resourceType: 'Procedure', status: 'completed', performedDateTime: '2020-13-45' },
			{ resourceType: 'Consent', status: 'active', dateTime: '2021-02-03' }
		] as unknown as FhirResource[];
		const entries = resources.map((resource, i) => ({ reference: `x/${i}`, resource }));
		const { container } = render(Timeline, {
			section: { ...base, entries },
			doc,
			title: 'Procedures'
		});
		expect(container.textContent).toContain('2020-13');
		expect(container.textContent).toContain('2021');
		expect(container.textContent).not.toContain('Date not recorded');
	});

	it('lists an entry that is neither a procedure nor an immunization as not recorded', () => {
		const doc = exampleDoc('bundle-ips-all-sections');
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		const { container } = render(Timeline, { section, doc, title: 'Allergies' });
		const items = container.querySelectorAll('.timeline-list-item');
		expect(items.length).toBe(section.entries.length);
		expect(items.length).toBeGreaterThan(0);
		expect(container.textContent).toContain('Date not recorded');
		expect(container.querySelector('.timeline-list-item > time[datetime]')).toBeNull();
	});
});
