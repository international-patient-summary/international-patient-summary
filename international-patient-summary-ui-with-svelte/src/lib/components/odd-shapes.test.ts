// Never crash, never drop silently (spec §7, §8): null items, shapes no FHIR
// version has, and numbers Intl cannot write; and "Stated by the patient" and a
// report's status in every view (F-ENTRY-4, F-VIEW-4).
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Bundle, FhirResource } from 'fhir/r4';
import PatientBanner from './PatientBanner.svelte';
import EntryList from './sections/EntryList.svelte';
import Timeline from './sections/Timeline.svelte';
import Viewer from './Viewer.svelte';
import { buildDocument } from '../fhir/composition.ts';
import { parseText } from '../fhir/parse.ts';
import { exportJson } from '../export/json.ts';
import { recordDecimals } from '../fhir/decimals.ts';
import { exportMarkdown } from '../export/markdown.ts';
import { formatQuantityNumber, formatQuantityValue, PATIENT_ASSERTED } from '../fhir/format.ts';
import { sectionModels } from '../fhir/models.ts';
import { setupI18n } from '../i18n.ts';
import type { IpsDocument, IpsSection } from '../fhir/types.ts';
import { allergiesDoc, context, exampleDoc, exampleJson } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const text = (el: Element) =>
	(el.textContent ?? '').replace(/[\u{2066}-\u{2069}]/gu, '').replace(/\s+/g, ' ');

/** `value` with a null at the start and end of every array that holds objects. */
function withNulls(value: unknown): unknown {
	if (Array.isArray(value)) {
		const items = value.map(withNulls);
		return items.some((item) => typeof item === 'object' && item !== null)
			? [...items, null]
			: items;
	}
	if (typeof value !== 'object' || value === null) return value;
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withNulls(v)]));
}

describe('null items', () => {
	it.each(['bundle-ips-all-sections', 'IPS-examples-Bundle-01'])(
		'%s reads the same with a null in every list',
		(name) => {
			const doc = buildDocument(withNulls(exampleJson(name)));
			expect(exportMarkdown(doc, context())).toBe(exportMarkdown(exampleDoc(name), context()));
			const { container } = render(Viewer, { doc });
			expect(container.querySelectorAll('.ips-section').length).toBe(doc.sections.length);
		}
	);

	it('rejects a leading null before Composition and never rewrites source arrays', () => {
		const original = exampleJson('bundle-minimal') as Bundle;
		expect(() => buildDocument({ ...original, entry: [null, ...original.entry!] })).toThrow();
		const yaml =
			'unknown: [null, test, null]\n' +
			'resourceType: Bundle\ntype: document\nentry: ' +
			JSON.stringify([...original.entry!, null]);
		const parsed = parseText(yaml, { filename: 'test.yaml' });
		const before = structuredClone(parsed.data);
		const doc = buildDocument(parsed.data);
		expect(parsed.data).toEqual(before);
		expect(doc.bundle).toHaveProperty('unknown', [null, 'test', null]);
		expect(JSON.parse(exportJson(parsed.data as Bundle, parsed.rawJson))).toEqual(before);
	});

	it('keeps a null that a _name array explains', () => {
		const bundle = exampleJson('bundle-minimal') as Bundle;
		const patient = bundle.entry!.find((e) => e.resource!.resourceType === 'Patient')!
			.resource as unknown as { name: object[] };
		patient.name = [{ family: 'X', given: [null, 'Ann'], _given: [{ extension: [] }, null] }];
		const { name } = buildDocument(bundle).patient!;
		expect(name![0].given).toEqual([null, 'Ann']);
	});
});

describe('a shape no FHIR version has', () => {
	const odd = { code: { text: 'Test pollen' }, criticality: 'high', reaction: 'hives' };

	it('keeps the readable parts of an allergy with malformed manifestations', () => {
		const doc = allergiesDoc({
			allergy: {
				...odd,
				reaction: [{ manifestation: 'bad' }, { manifestation: [{ text: 'Itch' }] }]
			}
		});
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(sectionModels(section, doc, context())[0]).toMatchObject({
			kind: 'allergy',
			criticality: 'high',
			title: 'Test pollen',
			reaction: expect.stringMatching(/Itch.*Reaction.*could not be shown/)
		});
	});

	it('recognizes a malformed component list before formatting', () => {
		const doc = allergiesDoc({ allergy: { resourceType: 'Observation', component: 'bad' } });
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(sectionModels(section, doc, context())[0].kind).toBe('generic');
	});

	it('propagates unexpected reader failures', () => {
		const doc = allergiesDoc({ allergy: {} });
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(() =>
			sectionModels(section, doc, {
				...context(),
				t: () => {
					throw new TypeError('formatter defect');
				}
			})
		).toThrow('formatter defect');
	});

	it('keeps the allergy and says which detail could not be shown', () => {
		const doc = allergiesDoc({ allergy: odd });
		const words = 'Reaction record that could not be shown here';
		const { container } = render(Viewer, { doc });
		expect(text(container.querySelector('[data-section="allergies"]')!)).toContain(words);
		const danger = text(container.querySelector('.patient-danger')!);
		expect(danger).toContain(words);
		expect(danger).toContain('Test pollen');
		expect(container.querySelector('.patient-danger [data-criticality="high"]')).toBeTruthy();
		expect(danger).not.toContain('No active allergies');
		expect(exportMarkdown(doc, context()).replace(/[\u{2066}-\u{2069}]/gu, '')).toContain(words);
	});

	it('shows the results of a report that could not be shown', () => {
		const doc = exampleDoc('bundle-ips-all-sections');
		const observation = { resourceType: 'Observation', status: 'final', code: { text: 'LDL' } };
		const report = {
			resourceType: 'DiagnosticReport',
			category: 'x',
			conclusionCode: 5,
			issued: 3
		};
		const section = {
			...doc.sections[0],
			state: 'known',
			entries: [report, observation].map((resource, i) => ({
				reference: `r/${i}`,
				resource: { ...resource, ...(i ? {} : { result: [null] }) } as unknown as FhirResource
			}))
		} as unknown as IpsSection;
		const models = sectionModels(section, doc, context());
		expect(models.map((m) => m.kind)).toEqual(['generic', 'observation']);
	});

	it('says so when the document itself cannot be shown', () => {
		const doc = exampleDoc('bundle-minimal');
		const broken = {
			...doc,
			get sections(): IpsSection[] {
				throw new Error('odd');
			}
		} as IpsDocument;
		const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { container } = render(Viewer, { doc: broken });
		expect(text(container)).toContain('This document could not be shown.');
		expect(container.querySelector('button')).not.toBeNull();
		expect(logged).not.toHaveBeenCalled();
		logged.mockRestore();
	});
});

it('writes a number with more decimal places than Intl can', () => {
	expect(formatQuantityValue({ value: 1e-120, unit: 'mol/L' }, 'en-US')).toBe('1e-120\xa0mol/L');
	expect(formatQuantityNumber({ value: 1e-120, comparator: '<' }, 'en-US')).toBe('<1e-120');
});

describe('"Stated by the patient" in every view', () => {
	const meta = { security: [PATIENT_ASSERTED] };
	const said = 'Stated by the patient';
	const all = () => {
		const bundle = exampleJson('bundle-ips-all-sections') as Bundle;
		for (const e of bundle.entry!)
			if (e.resource!.resourceType !== 'Composition') e.resource!.meta = meta;
		return buildDocument(bundle);
	};

	it('shows the source and exact range of a nested member in the rendered row and Markdown', () => {
		const raw = JSON.stringify({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					resourceType: 'Composition',
					subject: { reference: 'Patient/p' },
					section: [
						{ code: { coding: [{ code: '30954-2' }] }, entry: [{ reference: 'Observation/p' }] }
					]
				},
				{ resourceType: 'Patient', id: 'p' },
				{
					resourceType: 'Observation',
					id: 'p',
					code: { text: 'Panel' },
					status: 'final',
					hasMember: [{ reference: 'Observation/m' }]
				},
				{
					resourceType: 'Observation',
					id: 'm',
					meta,
					code: { text: 'Member' },
					status: 'final',
					valueQuantity: { value: 4 },
					referenceRange: [{ high: { value: 6 } }]
				}
			].map((resource) => ({ resource }))
		})
			.replace('"value":4', '"value":4.00')
			.replace('"value":6', '"value":6.000');
		const data = JSON.parse(raw);
		recordDecimals(data, raw);
		const doc = buildDocument(data);
		const section = doc.sections.find((s) => s.key === 'results')!;
		const row = render(EntryList, { section, doc, title: 'Results' }).container;
		for (const output of [text(row), exportMarkdown(doc, context())]) {
			for (const part of ['Member', '4.00', '6.000', said]) expect(output).toContain(part);
		}
	});

	it('is in the banner, results, reports and the timeline', () => {
		const doc = all();
		expect(
			text(render(PatientBanner, { doc }).container.querySelector('.patient-danger')!)
		).toContain(said);
		const results = doc.sections.find((s) => s.key === 'results')!;
		const table = render(EntryList, { section: results, doc, title: 'Results' }).container;
		for (const row of table.querySelectorAll('tbody tr')) expect(text(row)).toContain(said);
		const procedures = doc.sections.find((s) => s.key === 'procedures')!;
		const timeline = render(Timeline, { section: procedures, doc, title: 'Procedures' }).container;
		for (const item of timeline.querySelectorAll('.timeline-list-item'))
			expect(text(item)).toContain(said);
	});

	it("shows a report's status and conclusion in a mixed section too", () => {
		const doc = exampleDoc('bundle-minimal');
		const resources = [
			{
				resourceType: 'DiagnosticReport',
				status: 'preliminary',
				code: { text: 'Lipid panel' },
				conclusion: 'LDL critically high'
			},
			{ resourceType: 'Condition', code: { text: 'Test condition' } }
		] as unknown as FhirResource[];
		const section = {
			...doc.sections[0],
			key: 'results',
			state: 'known',
			entries: resources.map((resource, i) => ({ reference: `r/${i}`, resource }))
		} as unknown as IpsSection;
		const words = text(render(EntryList, { section, doc, title: 'Results' }).container);
		expect(words).toContain('Preliminary');
		expect(words).toContain('LDL critically high');
	});
});
