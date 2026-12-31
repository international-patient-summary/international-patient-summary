// Follow-up to the 31 December 2026 audit: a reaction's substance, AU35 (the
// interface's status words inside Lily items) and AU10. All data is fictional.
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { tick } from 'svelte';
import { beforeAll, describe, expect, it } from 'vitest';
import PatientBanner from './PatientBanner.svelte';
import Viewer from './Viewer.svelte';
import { buildDocument } from '../fhir/composition.ts';
import { exportMarkdown } from '../export/markdown.ts';
import { setupI18n } from '../i18n.ts';
import { context } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const text = (el: Element) =>
	(el.textContent ?? '').replace(/[\u{2066}-\u{2069}]/gu, '').replace(/\s+/g, ' ');

type Resource = { resourceType: string; id: string; [key: string]: unknown };

/** One Composition section per [LOINC code, resources] pair. */
function docOf(parts: [string, Resource[]][], language = 'en') {
	const composition = {
		resourceType: 'Composition',
		language,
		subject: { reference: 'Patient/p' },
		section: parts.map(([code, resources]) => ({
			code: { coding: [{ system: 'http://loinc.org', code }] },
			entry: resources.map((r) => ({ reference: `${r.resourceType}/${r.id}` }))
		}))
	};
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [composition, { resourceType: 'Patient', id: 'p' }, ...parts.flatMap(([, r]) => r)].map(
			(resource) => ({ resource })
		)
	});
}

const allergy = (reaction: object[], name = 'Test penicillins'): Resource => ({
	resourceType: 'AllergyIntolerance',
	id: 'a',
	code: { text: name },
	criticality: 'high',
	reaction
});
const reaction = (substance: string, manifestation: string, severity = 'severe') => ({
	substance: { text: substance },
	manifestation: [{ text: manifestation }],
	severity
});
const markdownRow = (doc: ReturnType<typeof docOf>, words: string) =>
	exportMarkdown(doc, context())
		.split('\n')
		.find((line) => line.includes(words)) ?? '';

describe('the substance a reaction names', () => {
	const doc = docOf([
		[
			'48765-2',
			[
				allergy([
					reaction('Test amoxicillin', 'Test hives'),
					reaction('Test ampicillin', 'Test itch')
				])
			]
		]
	]);
	const both = 'Test amoxicillin (Test hives); Test ampicillin (Test itch)';

	it('is in Markdown, beside what it caused', () => {
		const out = exportMarkdown(doc, context());
		expect(out).toContain('| Reaction substance |');
		expect(markdownRow(doc, 'Test penicillins')).toContain(both);
	});
	it('is on screen, in the section and in the banner, under an interface label', async () => {
		const arabic = docOf(
			[['48765-2', [allergy([reaction('Test amoxicillin', 'Test hives')])]]],
			'ar'
		);
		for (const { container } of [
			render(Viewer, { doc: arabic }),
			render(PatientBanner, { doc: arabic })
		]) {
			await tick();
			const line = container.querySelector('.allergy-record-list-item .reaction-substance')!;
			expect(text(line).trim()).toBe('Reaction substance: Test amoxicillin (Test hives)');
			const label = line.querySelector('[lang]')!;
			expect(label.getAttribute('lang')).toBe('en-US');
			expect(line.closest('[lang="ar"]')).not.toBeNull();
		}
	});
	it('is listed without a manifestation, with its severity where they differ', () => {
		const mixed = docOf([
			[
				'48765-2',
				[
					allergy([
						{ substance: { text: 'Test amoxicillin' }, severity: 'mild' },
						reaction('Test ampicillin', 'Test itch')
					])
				]
			]
		]);
		expect(markdownRow(mixed, 'Test penicillins')).toContain(
			'Test amoxicillin (Mild reaction); Test ampicillin (Test itch)'
		);
	});
	it('is not said twice when it is the name', () => {
		const same = docOf([['48765-2', [allergy([reaction('test penicillins', 'Test hives')])]]]);
		expect(exportMarkdown(same, context())).not.toContain('Reaction substance');
		const { container } = render(Viewer, { doc: same });
		expect(container.querySelector('.reaction-substance')).toBeNull();
	});
});

it('AU10: shows the dose and frequency of a weekly medicine on screen', () => {
	const weekly = {
		resourceType: 'MedicationStatement',
		id: 'm',
		status: 'active',
		medicationCodeableConcept: { text: 'Test methotrexate' },
		dosage: [
			{
				doseAndRate: [{ doseQuantity: { value: 7.5, unit: 'mg' } }],
				timing: { repeat: { frequency: 1, period: 1, periodUnit: 'wk' } }
			}
		]
	};
	const { container } = render(Viewer, { doc: docOf([['10160-0', [weekly]]]) });
	const item = text(container.querySelector('.medication-record-list-item')!).replaceAll(
		'\u{a0}',
		' '
	);
	expect(item).toContain('1 times every 1 week');
	expect(item).toContain('7.5 mg');
});

describe('AU35: status words inside a record list item', () => {
	const resource = (resourceType: string, rest: object): Resource => ({
		resourceType,
		id: resourceType.toLowerCase(),
		...rest
	});
	const status = (system: string, code: string) => ({
		coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code }]
	});
	const doc = docOf(
		[
			[
				'48765-2',
				[
					{
						...allergy([reaction('Test amoxicillin', 'Test hives')]),
						type: 'allergy',
						category: ['medication'],
						clinicalStatus: status('allergyintolerance-clinical', 'active'),
						verificationStatus: status('allergyintolerance-verification', 'unconfirmed')
					}
				]
			],
			[
				'10160-0',
				[
					resource('MedicationStatement', {
						status: 'active',
						medicationCodeableConcept: { text: 'Test medicine' }
					})
				]
			],
			[
				'11450-4',
				[
					resource('Condition', {
						code: { text: 'Test condition' },
						clinicalStatus: { text: 'Test own status' },
						severity: { text: 'Test own severity' }
					})
				]
			],
			[
				'104605-1',
				[
					resource('Flag', {
						status: 'active',
						category: [{ text: 'Test own category' }],
						code: { text: 'Test alert' }
					})
				]
			],
			[
				'30954-2',
				[
					resource('Observation', {
						status: 'preliminary',
						code: { text: 'Test result' },
						valueString: 'Test value'
					}),
					resource('Specimen', { type: { text: 'Test specimen' } })
				]
			]
		],
		'ar'
	);
	const lang = (container: Element, selector: string) => {
		const found = [...container.querySelectorAll(selector)];
		expect(found.length, selector).toBeGreaterThan(0);
		return found.map((el) => el.closest('[lang]')!.getAttribute('lang') ?? '');
	};
	const only = (words: string[], language: string) =>
		expect(new Set(words)).toEqual(new Set([language]));

	it('carry the interface’s language, and the document’s words keep theirs', async () => {
		const { container } = render(Viewer, { doc });
		await tick();
		for (const part of [
			'.allergy-record-list-item-severity',
			'.allergy-record-list-item-criticality',
			'.allergy-record-list-item-clinical-status',
			'.allergy-record-list-item-verification-status',
			'.allergy-record-list-item-type',
			'.allergy-record-list-item-category',
			'.medication-record-list-item-status',
			'.observation-view-status'
		])
			only(lang(container, part), 'en-US');
		for (const part of [
			'.allergy-record-list-item-substance',
			'.allergy-record-list-item-reaction',
			'.problem-record-list-item-clinical-status',
			'.problem-record-list-item-severity'
		])
			only(lang(container, part), 'ar');
	});
	it('does so in the banner, where an alert’s category is the document’s', async () => {
		const { container } = render(PatientBanner, { doc });
		await tick();
		only(lang(container, '.allergy-record-list-item-severity'), 'en-US');
		only(lang(container, '.allergy-record-list-item-criticality'), 'en-US');
		only(lang(container, '.allergy-record-list-item-verification-status'), 'en-US');
		only(lang(container, '.record-list-item-status'), 'ar');
	});
	it('follows a change of interface language', async () => {
		const { container } = render(Viewer, { doc });
		await locale.set('en-GB');
		await waitLocale();
		await tick();
		only(lang(container, '.allergy-record-list-item-severity'), 'en-GB');
		await locale.set('en-US');
		await waitLocale();
	});
});
