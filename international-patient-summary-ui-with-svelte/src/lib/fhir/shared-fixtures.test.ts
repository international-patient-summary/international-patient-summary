// The cases every reader must agree on (spec/fixtures, at the repository root).
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import PatientBanner from '../components/PatientBanner.svelte';
import { buildDocument, DocumentError } from './composition.ts';
import { observationText, sectionModels } from './models.ts';
import { setupI18n } from '../i18n.ts';
import { checkIps, listingOf } from '../service/service.ts';
import { context } from '../test-helpers.ts';

interface Case {
	name: string;
	bundle: Record<string, unknown>;
	patient: string | null;
	listed: string | null;
	medications?: string[];
	results?: string[];
	devices?: string[];
	allergies?: { state: string; entries: string[]; alert?: string[] };
}

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const FILE = join(import.meta.dirname, '../../../../spec/fixtures/readers.json');
const { cases, subjectChecks } = JSON.parse(readFileSync(FILE, 'utf8')) as {
	cases: Case[];
	subjectChecks: { reference: string; accepted: boolean }[];
};

it.each(subjectChecks)('checks Unicode whitespace in $reference', ({ reference, accepted }) => {
	const composition = {
		resourceType: 'Composition',
		type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
		subject: { reference }
	};
	expect(
		checkIps({ resourceType: 'Bundle', type: 'document', entry: [{ resource: composition }] })
	).toBe(accepted ? undefined : 'no_subject');
});

describe.each(cases)('$name', (item) => {
	const { bundle, patient, listed, allergies } = item;
	it('opens for the patient meant, or not at all', () => {
		if (patient === null) expect(() => buildDocument(bundle)).toThrow(DocumentError);
		else expect(buildDocument(bundle).patient?.name?.[0]?.family).toBe(patient);
	});

	it('is listed under that name only', () => {
		expect(listingOf('id', bundle).patient).toBe(listed ?? undefined);
	});

	for (const key of ['medications', 'devices'] as const) {
		if (item[key])
			it('reads the ' + key + ' section', () => {
				const doc = buildDocument(bundle);
				const section = doc.sections.find((s) => s.key === key)!;
				expect(section.state).toBe('known');
				expect(sectionModels(section, doc, context()).map((m) => m.title)).toEqual(item[key]);
			});
	}

	if (item.results)
		it('keeps direct, inline and linked results once each', () => {
			const doc = buildDocument(bundle);
			const section = doc.sections.find((s) => s.key === 'results')!;
			const results = sectionModels(section, doc, context()).flatMap((m) =>
				m.kind === 'report' ? m.results : []
			);
			expect(results.map((r) => r.title + ': ' + observationText(r)).join('; ')).toEqual(
				item.results?.join('; ')
			);
		});

	it.runIf(allergies)('reads the allergies section the same way', () => {
		const doc = buildDocument(bundle);
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(section.state).toBe(allergies!.state);
		expect(sectionModels(section, doc, context()).map((m) => m.title)).toEqual(allergies!.entries);
		if (allergies!.alert) {
			const { container, unmount } = render(PatientBanner, { doc });
			const alertItems = [
				...container.querySelectorAll(
					'.patient-danger [data-criticality="high"] .allergy-record-list-item-substance'
				)
			];
			expect(alertItems.map((el) => el.textContent?.trim())).toEqual(allergies!.alert);
			unmount();
		}
	});
});
