// Branch coverage for the section and banner components: entries marked in
// error, immunizations with a lot and performer, generic entries with extra
// fields, a section titled differently by its document, and a sparse banner.
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import PatientBanner from './PatientBanner.svelte';
import SectionView from './SectionView.svelte';
import Viewer from './Viewer.svelte';
import { buildDocument } from '../fhir/composition.ts';
import { setupI18n } from '../i18n.ts';
import { viewer } from '../state.svelte.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

beforeEach(() => {
	viewer.clear();
	viewer.showCodes = false;
});

const text = (el: Element) => (el.textContent ?? '').replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ');

/** A document with one section (`loinc`, `title`) listing `resources`, and `patient`. */
function doc(loinc: string, resources: object[], patient: object = {}, title = 'Section') {
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			{
				fullUrl: 'urn:uuid:c',
				resource: {
					resourceType: 'Composition',
					type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
					subject: { reference: 'urn:uuid:p' },
					section: [
						{
							title,
							code: { coding: [{ system: 'http://loinc.org', code: loinc }] },
							entry: resources.map((_, i) => ({ reference: `urn:uuid:r${i}` }))
						}
					]
				}
			},
			{ fullUrl: 'urn:uuid:p', resource: { resourceType: 'Patient', ...patient } },
			...resources.map((resource, i) => ({ fullUrl: `urn:uuid:r${i}`, resource }))
		]
	});
}

function renderSection(d: ReturnType<typeof doc>) {
	const section = d.sections.find((s) => s.present)!;
	return render(SectionView, { section, doc: d }).container;
}

describe('EntryList', () => {
	it('marks a problem entered in error', () => {
		const container = renderSection(
			doc('11450-4', [
				{
					resourceType: 'Condition',
					code: { text: 'Mistake' },
					verificationStatus: { coding: [{ code: 'entered-in-error' }] }
				}
			])
		);
		expect(container.querySelector('.entered-in-error')).not.toBeNull();
	});

	it('shows an immunization’s lot number and performer', () => {
		const container = renderSection(
			doc('11369-6', [
				{
					resourceType: 'Immunization',
					status: 'completed',
					vaccineCode: { text: 'MMR' },
					occurrenceDateTime: '2010-01-01',
					lotNumber: 'LOT-9',
					performer: [{ actor: { display: 'Nurse Example' } }]
				}
			])
		);
		expect(text(container)).toContain('LOT-9');
		expect(text(container)).toContain('Nurse Example');
	});

	it('lists a generic entry’s extra fields', () => {
		const container = renderSection(
			doc('18776-5', [
				{
					resourceType: 'CarePlan',
					status: 'active',
					intent: 'plan',
					subject: { reference: 'urn:uuid:p' },
					title: 'Plan',
					activity: [{ detail: { code: { text: 'Walking' } } }]
				}
			])
		);
		expect(text(container)).toContain('Walking');
	});
});

describe('SectionView', () => {
	it('shows the document’s own section title when it differs, and its code when asked', async () => {
		viewer.showCodes = true;
		const container = renderSection(doc('11450-4', [], {}, 'My problems'));
		expect(text(container)).toContain('“My problems”');
		const code = container.querySelector('.ips-section-code')!;
		expect(code.hasAttribute('hidden')).toBe(false);
		expect(text(code)).toContain('11450-4');
	});

	it('renders scoped absent notes alongside active entries and shows raw code on generic sections', () => {
		viewer.showCodes = true;
		const allergyDoc = doc('48765-2', [
			{
				resourceType: 'AllergyIntolerance',
				code: { text: 'Penicillin' }
			},
			{
				resourceType: 'AllergyIntolerance',
				code: {
					coding: [
						{
							system: 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips',
							code: 'no-known-food-allergies',
							display: 'No known food allergies'
						}
					]
				}
			}
		]);
		const allergyContainer = renderSection(allergyDoc);
		expect(text(allergyContainer.querySelector('.ips-section-absent-notes')!)).toContain(
			'No known food allergies'
		);

		const genericContainer = renderSection(doc('99999-9', [], {}, 'Custom'));
		expect(text(genericContainer.querySelector('.ips-section-code')!)).toBe('99999-9');
	});

	it('renders ResultsTable report metadata and Flag alert details', () => {
		const reportDoc = doc('30954-2', [
			{
				resourceType: 'DiagnosticReport',
				status: 'final',
				code: { text: 'CBC Panel' },
				effectiveDateTime: '2024-05-01',
				conclusion: 'Within normal limits',
				result: [{ reference: 'urn:uuid:r1' }]
			},
			{
				resourceType: 'Observation',
				status: 'final',
				code: { text: 'Hemoglobin' },
				valueQuantity: { value: 14, unit: 'g/dL' }
			}
		]);
		const reportContainer = renderSection(reportDoc);
		expect(text(reportContainer)).toContain('CBC Panel');
		expect(text(reportContainer)).toContain('Within normal limits');

		const flagDoc = doc('104605-1', [
			{
				resourceType: 'Flag',
				status: 'active',
				code: { text: 'Falls risk' },
				category: [{ text: 'Safety' }],
				period: { start: '2024-01-01', end: '2024-12-31' }
			}
		]);
		const flagContainer = renderSection(flagDoc);
		expect(text(flagContainer)).toContain('Safety');
		expect(text(flagContainer)).toContain('2024');
	});
});

describe('Viewer', () => {
	it('displays pasted text source and print header with non-date birthDate', () => {
		const d = doc('11450-4', [], { name: [{ text: 'Jane Doe' }], birthDate: 'not-a-date' });
		viewer.open({ data: d.bundle, format: 'yaml', source: { kind: 'text' } });
		const { container } = render(Viewer, { doc: d });
		expect(text(container.querySelector('.viewer-loaded')!)).toContain('YAML');
		expect(text(container.querySelector('.print-header')!)).toContain('Jane Doe');
		expect(text(container.querySelector('.print-header')!)).toContain('not-a-date');

		viewer.open({ data: d.bundle, format: 'json', source: { kind: 'file' } });
		const r2 = render(Viewer, { doc: d });
		expect(text(r2.container.querySelector('.viewer-loaded')!)).toContain('JSON');
	});
});

describe('PatientBanner', () => {
	it('says the name is not stated, and shows an identifier without a system plainly', () => {
		const { container } = render(PatientBanner, {
			doc: doc('11450-4', [], { identifier: [{ value: 'A1' }] })
		});
		expect(text(container.querySelector('.patient-name')!)).toBe('Not stated');
		expect(container.querySelector('.patient-identifier-system')).toBeNull();
		expect(text(container)).toContain('A1');
	});
});
