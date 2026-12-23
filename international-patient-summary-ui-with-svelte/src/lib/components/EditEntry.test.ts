// "Edit" on a clinical entry (spec §6.12), over the viewer's open document.
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { locale, waitLocale } from '@sveltia/i18n';
import { afterEach, beforeAll, expect, it } from 'vitest';
import EditEntry from './EditEntry.svelte';
import { loadText } from '../fhir/load.ts';
import { sectionModels } from '../fhir/models.ts';
import { formatContext, setupI18n } from '../i18n.ts';
import { viewer } from '../state.svelte.ts';
import { exampleDoc } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
	// jsdom has no modal dialogs.
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
	};
});
afterEach(() => viewer.clear());

const CODES: Record<string, string> = {
	AllergyIntolerance: '48765-2',
	Condition: '11450-4',
	MedicationStatement: '10160-0'
};
const status = (system: string, code: string) => ({
	coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code }]
});
const ALLERGY = {
	resourceType: 'AllergyIntolerance',
	code: { text: 'Test pollen' },
	criticality: 'high',
	clinicalStatus: status('allergyintolerance-clinical', 'active'),
	verificationStatus: status('allergyintolerance-verification', 'confirmed')
};
const CONDITION = {
	resourceType: 'Condition',
	code: { text: 'Test condition' },
	clinicalStatus: status('condition-clinical', 'active'),
	verificationStatus: status('condition-ver-status', 'confirmed'),
	onsetDateTime: '2020-05-06'
};
const MEDICINE = {
	resourceType: 'MedicationStatement',
	status: 'active',
	medicationCodeableConcept: { text: 'Test medicine' },
	effectivePeriod: { start: '2021-02-03' }
};

// Names carry the invisible marks MF2 puts around a value.
const plain = (name: string) => name.replace(/[\u{2066}-\u{2069}]/gu, '');
const button = (name: string) =>
	screen.getByRole('button', { name: (found) => plain(found) === name });
const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const choice = (name: string) => screen.getByRole('combobox', { name }) as HTMLSelectElement;
const model = () => {
	const section = viewer.doc!.sections[0];
	return sectionModels(section, viewer.doc!, formatContext())[0];
};

async function open(resource: { resourceType: string; [key: string]: unknown }) {
	const { resourceType } = resource;
	const section = {
		code: { coding: [{ system: 'http://loinc.org', code: CODES[resourceType] }] },
		entry: [{ reference: `${resourceType}/e` }]
	};
	viewer.open(
		loadText(
			JSON.stringify({
				resourceType: 'Bundle',
				type: 'document',
				entry: [
					{
						resourceType: 'Composition',
						subject: { reference: 'Patient/p' },
						section: [section]
					},
					{ resourceType: 'Patient', id: 'p' },
					{ id: 'e', ...resource }
				].map((r) => ({ resource: r }))
			})
		)
	);
	const user = userEvent.setup();
	const view = render(EditEntry, { model: model(), doc: viewer.doc! });
	await user.click(screen.getByRole('button'));
	return { user, view };
}

async function fill(user: ReturnType<typeof userEvent.setup>, name: string, value: string) {
	await user.clear(input(name));
	if (value) await user.type(input(name), value);
}

it('changes the entry, marks it, and notes the change in words', async () => {
	const { user, view } = await open(ALLERGY);
	expect(screen.getByRole('dialog').textContent).toContain('Check it with your doctor');
	expect(screen.getByRole('dialog').textContent).toContain('Choose Confirmed only if');
	await fill(user, 'Substance', 'Test resin');
	await user.selectOptions(choice('Criticality'), 'Low risk');
	await user.click(button('Done'));
	expect(viewer.doc!.edited).toBe(true);
	expect(model()).toMatchObject({
		title: 'Test resin',
		criticality: 'low',
		sourceLabel: 'Stated by the patient'
	});
	const note = viewer.doc!.sections[0].narrative!;
	expect(note).toContain('Substance: “Test pollen” changed to “Test resin”.');
	expect(note).toContain('Criticality: “High risk” changed to “Low risk”.');
	expect(note).toContain('not by its authors');
	expect(note).not.toMatch(/[\u{2066}-\u{2069}]/u);
	await view.rerender({ model: model(), doc: viewer.doc! });
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(button('Edit Test resin')).toBeTruthy();
});

it('changes nothing on Cancel, on Close, or when nothing was changed', async () => {
	const { user } = await open(MEDICINE);
	const before = viewer.loaded;
	for (const way of ['Cancel', 'Close', 'Done']) {
		if (way !== 'Done') await fill(user, 'Medication', 'Other');
		await user.click(button(way));
		await waitFor(() => expect(document.activeElement).toBe(button('Edit Test medicine')));
		await user.click(button('Edit Test medicine'));
		expect(input('Medication').value).toBe('Test medicine');
	}
	expect(viewer.loaded).toBe(before);
});

const RULES: [
	string,
	typeof ALLERGY | typeof CONDITION | typeof MEDICINE,
	Record<string, string>,
	string
][] = [
	['a name', ALLERGY, { Substance: '' }, 'Enter a name.'],
	[
		'a severity without its reaction',
		ALLERGY,
		{ Severity: 'Severe reaction' },
		'Enter the reaction'
	],
	['an unreal date', ALLERGY, { Onset: '2025-02-30' }, 'Enter a real date'],
	['a future onset', CONDITION, { Onset: '9999' }, 'cannot be in the future'],
	['an active condition resolved', CONDITION, { Resolved: '2021' }, 'An active condition'],
	[
		'an end before the onset',
		CONDITION,
		{ 'Clinical status': 'Resolved', Resolved: '2020-04' },
		'cannot be before'
	],
	['an end before the start', MEDICINE, { 'End date': '2020' }, 'cannot be before'],
	[
		'a start after the end',
		{ ...MEDICINE, effectivePeriod: { start: '2020', end: '2021' } } as never,
		{ 'Start date': '2022' },
		'cannot be before'
	]
];
it.each(RULES)('refuses %s and says why', async (_, resource, changes, message) => {
	const { user } = await open(resource);
	const before = viewer.loaded;
	for (const [name, value] of Object.entries(changes))
		if (screen.queryByRole('combobox', { name })) await user.selectOptions(choice(name), value);
		else await fill(user, name, value);
	await user.click(button('Done'));
	expect(screen.getByRole('dialog').querySelector('.record-editor-error')!.textContent).toContain(
		message
	);
	expect(viewer.loaded).toBe(before);
});

it('lets an untouched time of day stand while the other date is corrected', async () => {
	const { user } = await open({
		...CONDITION,
		clinicalStatus: status('condition-clinical', 'resolved'),
		abatementDateTime: '2021-02-03T10:00:00Z'
	});
	await fill(user, 'Onset', '2022');
	await user.click(button('Done'));
	expect(screen.getByRole('dialog').querySelector('.record-editor-error')!.textContent).toContain(
		'cannot be before'
	);
	await fill(user, 'Onset', '2019-01-02');
	await user.click(button('Done'));
	expect(model().resource).toMatchObject({
		onsetDateTime: '2019-01-02',
		abatementDateTime: '2021-02-03T10:00:00Z'
	});
});

it('asks for a clinical status once an entry is no longer an error', async () => {
	const { user } = await open({
		...CONDITION,
		clinicalStatus: undefined,
		verificationStatus: status('condition-ver-status', 'entered-in-error')
	});
	expect(choice('Clinical status').selectedOptions[0].textContent).toBe('Not stated');
	await user.selectOptions(choice('Verification status'), 'Confirmed');
	await user.click(button('Done'));
	expect(screen.getByRole('dialog').textContent).toContain('Choose a clinical status.');
	await user.selectOptions(choice('Clinical status'), 'Active');
	await user.click(button('Done'));
	expect(model()).toMatchObject({ clinicalStatus: 'active', verificationStatus: 'confirmed' });
});

it('keeps an odd value the document has, and lets a medicine be planned', async () => {
	const { user } = await open({ ...MEDICINE, status: 'odd', effectiveDateTime: undefined });
	expect(choice('Status').selectedOptions[0].textContent).toBe('odd');
	await fill(user, 'End date', '9999');
	await user.click(button('Done'));
	expect(model().resource).toMatchObject({
		status: 'odd',
		effectivePeriod: { start: '2021-02-03', end: '9999' }
	});
});

it('is offered only for the document the viewer has open', () => {
	const doc = exampleDoc('bundle-minimal');
	const section = doc.sections.find((s) => s.key === 'allergies')!;
	render(EditEntry, { doc, model: sectionModels(section, doc, formatContext())[0] });
	expect(screen.queryByRole('button')).toBeNull();
	viewer.editEntry({} as never, { name: 'x' }, { text: '', locale: 'en' });
	expect(viewer.doc).toBeUndefined();
});
