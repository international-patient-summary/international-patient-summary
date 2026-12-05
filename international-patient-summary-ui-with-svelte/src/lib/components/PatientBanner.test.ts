import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, describe, expect, it } from 'vitest';
import PatientBanner from './PatientBanner.svelte';
import type { IpsDocument, ResolvedEntry, SectionKey, SectionState } from '../fhir/types.ts';
import { setupI18n } from '../i18n.ts';
import { exampleDoc, repeatedSectionsDoc } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const text = (el: Element) => (el.textContent ?? '').replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ');

/** The all-sections example with one section changed. */
function withSection(
	key: SectionKey,
	change: { state?: SectionState; entries?: ResolvedEntry[] } | 'remove'
): IpsDocument {
	const doc = exampleDoc('bundle-ips-all-sections');
	const sections =
		change === 'remove'
			? doc.sections.filter((s) => s.key !== key)
			: doc.sections.map((s) => (s.key === key ? { ...s, ...change } : s));
	return { ...doc, sections };
}

it.each(['2025-02-30', '2025-02-28T12:00:00Z'])(
	'shows the invalid birth date %s as plain text without an age',
	(birthDate) => {
		const doc = exampleDoc('bundle-minimal');
		doc.patient!.birthDate = birthDate;
		const { container } = render(PatientBanner, { doc });
		const facts = container.querySelector('.patient-facts')!;
		expect(text(facts)).toContain(birthDate);
		expect(facts.querySelector('time')).toBeNull();
		expect(facts.querySelector('.patient-age')).toBeNull();
	}
);

it('displays the usual name when the official name contains only a title', () => {
	const doc = exampleDoc('bundle-minimal');
	doc.patient!.name = [
		{ use: 'official', prefix: ['Dr'] },
		{ use: 'usual', text: 'Sam Rivera' }
	];
	const { container } = render(PatientBanner, { doc });
	expect(container.querySelector('.patient-name')?.textContent).toBe('Sam Rivera');
});

describe('PatientBanner danger box states', () => {
	it('shows allergies and active alerts from every matching section', () => {
		const { container } = render(PatientBanner, { doc: repeatedSectionsDoc() });
		const danger = text(container.querySelector('.patient-danger')!);
		for (const entry of ['Test pollen', 'Test resin', 'Test alert alpha', 'Test alert beta'])
			expect(danger).toContain(entry);
	});

	it('says there are no active alerts when the section is known but none is active', () => {
		const { container } = render(PatientBanner, {
			doc: withSection('alerts', { state: 'known', entries: [] })
		});
		const list = container.querySelectorAll('.patient-danger-group')[1];
		expect(list.querySelector('.record-list')?.getAttribute('data-status')).toBe('known');
		expect(text(list)).toContain('No active alerts');
	});

	it('keeps a scoped "no known" alert statement in the words of the document', () => {
		const doc = withSection('alerts', { state: 'known', entries: [] });
		const alerts = doc.sections.find((s) => s.key === 'alerts')!;
		alerts.absentEntries = [
			{
				reference: 'Flag/none',
				resource: {
					resourceType: 'Flag',
					id: 'none',
					status: 'active',
					code: { text: 'No known infection risk' },
					subject: { reference: 'Patient/test' }
				}
			}
		];
		const { container } = render(PatientBanner, { doc });
		const list = container.querySelectorAll('.patient-danger-group')[1];
		expect(text(list)).toContain('No known infection risk');
	});

	it('gives the reason when the alerts section is not recorded or unavailable', () => {
		for (const state of ['not-recorded', 'unavailable'] as const) {
			const { container, unmount } = render(PatientBanner, {
				doc: withSection('alerts', { state, entries: [] })
			});
			const list = container.querySelectorAll('.patient-danger-group')[1];
			expect(list.querySelector('.record-list')?.getAttribute('data-status')).toBe(state);
			unmount();
		}
	});

	it('shows no alerts group when the document has no alerts section', () => {
		const { container } = render(PatientBanner, { doc: withSection('alerts', 'remove') });
		expect(container.querySelectorAll('.patient-danger-group').length).toBe(1);
	});

	it('says allergies are omitted when the document has no allergies section', () => {
		const { container } = render(PatientBanner, { doc: withSection('allergies', 'remove') });
		const list = container.querySelector('.allergy-record-list')!;
		expect(list.getAttribute('data-status')).toBe('omitted');
		expect(text(list)).toContain('Section missing from document');
	});

	it('distinguishes a known section with no active allergy from explicit negation', () => {
		const { container } = render(PatientBanner, {
			doc: withSection('allergies', {
				state: 'known',
				entries: [
					{
						reference: 'AllergyIntolerance/past',
						resource: {
							resourceType: 'AllergyIntolerance',
							id: 'past',
							patient: { reference: 'Patient/test' },
							code: { text: 'Historical test allergen' },
							clinicalStatus: { coding: [{ code: 'resolved' }] }
						}
					}
				]
			})
		});
		const list = container.querySelector('.allergy-record-list')!;
		expect(list.getAttribute('data-status')).toBe('known');
		expect(text(list)).toContain('No active allergies listed in this section');
		expect(text(list)).not.toContain('Historical test allergen');
	});
});
