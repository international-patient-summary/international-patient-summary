// Editing an allergy, a problem or a medication statement (spec §6.12).
import { describe, expect, it } from 'vitest';
import type { Bundle, FhirResource, MedicationStatement } from 'fhir/r4';
import { exportMarkdown } from '../export/markdown.ts';
import { context, exampleDoc, exampleText, IG_FIXTURES } from '../test-helpers.ts';
import { buildDocument } from './composition.ts';
import { editEntry, entryFields, type EditableEntry, type EntryPatch } from './entry-edit.ts';
import { PATIENT_ASSERTED } from './format.ts';
import { sectionModels } from './models.ts';
import { sanitizeNarrative } from './narrative.ts';
import type { IpsDocument } from './types.ts';

const ctx = context();
const NOTE = { text: 'Changed <here> & now', locale: 'en-US' };
const CODES = {
	AllergyIntolerance: '48765-2',
	Condition: '11450-4',
	MedicationStatement: '10160-0',
	MedicationRequest: '10160-0'
};

type Entry = { resourceType: string; [key: string]: unknown };

/** A document with one section holding `entry`, and `others` beside it. */
function docOf(entry: Entry, others: object[] = [], text?: object) {
	const { resourceType } = entry;
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			{
				resource: {
					resourceType: 'Composition',
					subject: { reference: 'Patient/p' },
					section: [
						{
							code: {
								coding: [
									{ system: 'http://loinc.org', code: CODES[resourceType as keyof typeof CODES] }
								]
							},
							...(text && { text }),
							entry: [{ reference: `${resourceType}/e`, display: 'Old words' }]
						}
					]
				}
			},
			{ resource: { resourceType: 'Patient', id: 'p' } },
			{ resource: { id: 'e', ...entry } },
			...others.map((resource) => ({ resource }))
		]
	});
}

const entryOf = (doc: IpsDocument) => doc.sections[0].entries[0].resource as EditableEntry;
function edited(doc: IpsDocument, patch: EntryPatch) {
	return buildDocument(editEntry(doc, undefined, entryOf(doc), patch, NOTE).data);
}
const values = (doc: IpsDocument) =>
	Object.fromEntries((entryFields(entryOf(doc), doc, ctx) ?? []).map((f) => [f.key, f.value]));
const status = (system: string, code: string) => ({
	coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code }]
});

it.each(['active', 'recurrence', 'relapse'])(
	'keeps hidden abatement periods out of %s edits',
	(clinicalStatus) => {
		const abatementPeriod = { start: '2021-01-01', end: '2021-02-01' };
		const doc = docOf({
			resourceType: 'Condition',
			clinicalStatus: status('condition-clinical', 'resolved'),
			abatementPeriod
		});
		const fields = entryFields(entryOf(doc), doc, ctx)!;
		expect(fields.find((f) => f.key === 'clinicalStatus')?.options).not.toContain(clinicalStatus);
		expect(() => edited(doc, { clinicalStatus })).toThrow(/abatement/);
		expect(entryOf(edited(doc, { name: 'New name' }))).toMatchObject({ abatementPeriod });
	}
);

const ALLERGY = {
	resourceType: 'AllergyIntolerance',
	text: { status: 'generated', div: '<div>Old</div>' },
	code: { coding: [{ system: 'http://snomed.info/sct', code: '1', display: 'Test pollen' }] },
	clinicalStatus: status('allergyintolerance-clinical', 'active'),
	verificationStatus: status('allergyintolerance-verification', 'confirmed'),
	criticality: 'high',
	asserter: { reference: 'Practitioner/d' },
	recorder: { reference: 'Practitioner/d' },
	reaction: [
		{
			substance: { text: 'Old pollen' },
			severity: 'severe',
			manifestation: [{ text: 'Test hives' }]
		}
	]
};
const CONDITION = {
	resourceType: 'Condition',
	code: { text: 'Test condition' },
	clinicalStatus: status('condition-clinical', 'active'),
	verificationStatus: status('condition-ver-status', 'confirmed'),
	onsetDateTime: '2020-05'
};
const MEDICINE = {
	resourceType: 'MedicationStatement',
	status: 'active',
	statusReason: [{ text: 'Old reason' }],
	medicationReference: { reference: 'Medication/m' },
	informationSource: { reference: 'Practitioner/d' },
	effectivePeriod: { start: '2021-02-03' },
	dosage: [
		{
			route: { text: 'Oral' },
			doseAndRate: [{ doseQuantity: { value: 2, unit: 'tablet' } }],
			timing: { repeat: { frequency: 1, period: 1, periodUnit: 'd' } }
		}
	]
};
const MEDICATION = { resourceType: 'Medication', id: 'm', code: { text: 'Test medicine' } };

describe('entryFields', () => {
	it('uses the referenced medicine in the editor and export when the inline concept is empty', () => {
		const doc = docOf({ ...MEDICINE, medicationCodeableConcept: {} }, [MEDICATION]);
		expect(values(doc).name).toBe('Test medicine');
		expect(exportMarkdown(doc, ctx)).toContain('Test medicine');
	});

	it('keeps the referenced form and strength off a different inline medicine', () => {
		const doc = docOf({ ...MEDICINE, medicationCodeableConcept: { text: 'Inline' } }, [
			{
				...MEDICATION,
				form: { text: 'Other form' },
				ingredient: [{ strength: { numerator: { value: 5, unit: 'mg' } } }]
			}
		]);
		expect(values(doc).name).toBe('Inline');
		expect(sectionModels(doc.sections[0], doc, ctx)[0]).toMatchObject({
			title: 'Inline',
			form: undefined,
			strength: undefined
		});
	});

	it('offers what each kind of entry shows', () => {
		expect(values(docOf(ALLERGY))).toEqual({
			name: 'Test pollen',
			reaction: 'Test hives',
			severity: 'severe',
			criticality: 'high',
			clinicalStatus: 'active',
			verificationStatus: 'confirmed',
			onset: ''
		});
		expect(values(docOf(CONDITION))).toEqual({
			name: 'Test condition',
			clinicalStatus: 'active',
			verificationStatus: 'confirmed',
			onset: '2020-05',
			abatement: ''
		});
		expect(values(docOf(MEDICINE, [MEDICATION]))).toMatchObject({
			name: 'Test medicine',
			dosage: expect.stringMatching(/^2.tablet, Oral, .*day/),
			status: 'active',
			start: '2021-02-03',
			end: ''
		});
	});

	it('offers empty fields for an entry that says nothing', () => {
		expect(values(docOf({ resourceType: 'AllergyIntolerance' }))).toMatchObject({
			name: '',
			reaction: '',
			clinicalStatus: ''
		});
		expect(values(docOf({ ...ALLERGY, reaction: [] }))).toMatchObject({ reaction: '' });
		expect(values(docOf({ resourceType: 'Condition' }))).toMatchObject({ name: '' });
		expect(values(docOf({ resourceType: 'MedicationStatement' }))).toEqual({
			name: '',
			dosage: '',
			status: '',
			start: '',
			end: ''
		});
	});

	it('leaves out what one field could not say whole', () => {
		const two = { ...ALLERGY, reaction: [ALLERGY.reaction[0], ALLERGY.reaction[0]] };
		expect(values(docOf(two))).not.toHaveProperty('reaction');
		expect(values(docOf({ ...CONDITION, onsetAge: {} }))).not.toHaveProperty('onset');
		expect(
			values(docOf({ resourceType: 'Condition', onsetString: 'in childhood' }))
		).not.toHaveProperty('onset');
	});

	it('uses the only named reaction substance and protects it from reaction removal', () => {
		const doc = docOf({ ...ALLERGY, code: { text: ' ' } });
		expect(values(doc).name).toBe('Old pollen');
		expect(values(doc)).not.toHaveProperty('reaction');
		expect(values(doc)).not.toHaveProperty('severity');
		const changed = edited(doc, { criticality: 'low', reaction: '', severity: '' });
		expect(entryOf(changed)).toMatchObject({ criticality: 'low', reaction: ALLERGY.reaction });
		expect(exportMarkdown(changed, ctx)).toContain('Old pollen');
		const renamed = edited(doc, { name: 'New pollen', reaction: '' });
		expect(values(renamed).name).toBe('New pollen');
		expect(entryOf(renamed)).toMatchObject({
			reaction: [{ manifestation: [{ text: 'Test hives' }] }]
		});
		expect(JSON.stringify(entryOf(renamed))).not.toContain('Old pollen');
	});

	it.each([
		{ reaction: { manifestation: 'Rash' } },
		{ reaction: [{ manifestation: { text: 'Rash' } }] },
		{ reaction: [42] },
		{ reaction: [{ manifestation: [42] }] },
		{ reaction: [{ manifestation: [{ text: 42 }] }] },
		{ reaction: [{ manifestation: [{ text: 'Rash' }], severity: 'fatal' }] }
	])(
		'retains a malformed reaction without hiding the high-criticality allergy (%#)',
		({ reaction }) => {
			const doc = docOf({ ...ALLERGY, reaction, category: 'food' });
			expect(sectionModels(doc.sections[0], doc, ctx)[0]).toMatchObject({
				criticality: 'high',
				title: 'Test pollen'
			});
			expect(values(doc)).not.toHaveProperty('reaction');
			expect(entryOf(edited(doc, { reaction: 'Changed' }))).toMatchObject({ reaction });
		}
	);

	it('preserves the text behind a coded manifestation on form and direct edits', () => {
		const reaction = [
			{ manifestation: [{ coding: [{ display: 'Rash' }], text: 'Face only' }], severity: 'mild' }
		];
		const doc = docOf({ ...ALLERGY, reaction });
		expect(values(doc)).not.toHaveProperty('reaction');
		expect(entryOf(edited(doc, { reaction: 'Changed', severity: 'severe' }))).toMatchObject({
			reaction
		});
		expect(entryOf(edited(doc, { criticality: 'low' }))).toMatchObject({ reaction });
	});

	it('does not offer a reaction whose description the viewer does not show', () => {
		const described = {
			...ALLERGY,
			reaction: [{ ...ALLERGY.reaction[0], description: 'Needed adrenaline' }]
		};
		const doc = docOf(described);
		expect(values(doc)).not.toHaveProperty('reaction');
		expect(values(doc)).not.toHaveProperty('severity');
		const { data } = editEntry(
			doc,
			undefined,
			entryOf(doc) as EditableEntry,
			{ criticality: 'low' },
			NOTE
		);
		expect(JSON.stringify(data)).toContain('Needed adrenaline');
	});

	it.each([
		['a declaration', '<?xml version="1.0"?><div>Author words</div>'],
		['a comment', '<!-- made by hand --><div>Author words</div>'],
		['a prefixed root', '<x:div xmlns:x="http://www.w3.org/1999/xhtml">Author words</x:div>'],
		['no div', '<p>Author words</p>']
	])('keeps a section text that starts with %s', (_, div) => {
		const doc = docOf(ALLERGY);
		doc.sections[0].section!.text = { status: 'additional', div };
		const { data } = editEntry(
			doc,
			undefined,
			entryOf(doc) as EditableEntry,
			{ criticality: 'low' },
			NOTE
		);
		const text = buildDocument(data).sections[0].narrative!;
		expect(text).toContain('Author words');
		expect(text.indexOf(NOTE.text)).toBeLessThan(text.indexOf('Author words'));
		expect(text).not.toContain('<?xml');
	});

	it.each([
		['a non-list dosage', { text: 'Keep instructions' }],
		['an array as an item', [[]]],
		['a non-object item', [42]],
		['a non-text instruction', [{ patientInstruction: { text: 'Keep instructions' } }]],
		['a non-object route', [{ route: 42 }]],
		['a non-text route', [{ route: { text: 42 } }]],
		['a non-object timing', [{ timing: 42 }]],
		['a non-object range', [{ doseAndRate: [{ doseRange: [] }] }]],
		['a non-text quantity unit', [{ doseAndRate: [{ doseQuantity: { value: 2, unit: 42 } }] }]],
		['a non-boolean PRN flag', [{ asNeededBoolean: 0 }]],
		[
			'a non-text period unit',
			[{ timing: { repeat: { frequency: 1, period: 1, periodUnit: 42 } } }]
		],
		['a non-list dose', [{ doseAndRate: { doseQuantity: { value: 2 } } }]],
		['an array as a dose', [{ doseAndRate: [[]] }]],
		['a non-list event', [{ timing: { repeat: { when: 'MORN' } } }]],
		['a non-text event', [{ timing: { repeat: { when: ['MORN', 1] } } }]],
		[
			'a route with hidden text',
			[{ route: { coding: [{ display: 'Ophthalmic route' }], text: 'Left eye only' } }]
		],
		[
			'a coded schedule',
			[{ timing: { code: { coding: [{ code: 'BID' }], text: 'Morning and evening' } } }]
		],
		[
			'a coded reason',
			[{ asNeededCodeableConcept: { coding: [{ display: 'Pain' }], text: 'Severe pain' } }]
		],
		[
			'a quantity extension',
			[{ doseAndRate: [{ doseQuantity: { value: 2, extension: [{ url: 'urn:test' }] } }] }]
		],
		[
			'a coded range limit',
			[{ doseAndRate: [{ doseRange: { low: { value: 2, unit: 'tablet', code: 'TAB' } } }] }]
		],
		['two steps', [{ text: 'a' }, { text: 'b' }]],
		['a maximum', [{ text: 'a', maxDosePerPeriod: {} }]],
		['a second text', [{ text: 'a', patientInstruction: 'b' }]],
		[
			'text and a structured dose',
			[{ text: 'Take as directed', doseAndRate: [{ doseQuantity: { value: 7.5, unit: 'mg' } }] }]
		],
		[
			'instructions and a structured dose',
			[
				{
					patientInstruction: 'Take as directed',
					doseAndRate: [{ doseQuantity: { value: 7.5, unit: 'mg' } }]
				}
			]
		],
		[
			'a frequency with an event',
			[{ timing: { repeat: { frequency: 1, period: 1, periodUnit: 'd', when: ['MORN'] } } }]
		],
		['partial timing', [{ timing: { repeat: { period: 2, periodUnit: 'd' } } }]],
		['an explicit non-PRN instruction', [{ asNeededBoolean: false }]],
		['a typed dose', [{ doseAndRate: [{ type: { text: 'ordered' } }] }]],
		['both dose forms', [{ doseAndRate: [{ doseQuantity: { value: 2 }, doseRange: {} }] }]],
		['a count', [{ timing: { repeat: { count: 1 } } }]],
		['a rate', [{ doseAndRate: [{ rateQuantity: {} }] }]]
	])('does not offer a dosage with %s the viewer does not show', (_, dosage) => {
		const doc = docOf({ ...MEDICINE, dosage });
		expect(values(doc)).not.toHaveProperty('dosage');
		expect(entryOf(edited(doc, { status: 'stopped' }))).toMatchObject({ dosage });
		expect(entryOf(edited(doc, { dosage: 'Take with food' }))).toMatchObject({ dosage });
	});

	it('keeps readable instructions beside a malformed dosage item', () => {
		const doc = docOf({
			...MEDICINE,
			dosage: [null, 42, { text: 42, patientInstruction: 'Keep instructions' }]
		});
		expect(values(doc)).not.toHaveProperty('dosage');
		expect(exportMarkdown(doc, ctx)).toContain('Keep instructions');
	});

	it('offers nothing for a prescription, a changed meaning or a contained entry', () => {
		const none = (doc: IpsDocument, r: FhirResource = entryOf(doc)) =>
			expect(entryFields(r, doc, ctx)).toBeUndefined();
		none(docOf({ ...MEDICINE, resourceType: 'MedicationRequest' }));
		none(docOf({ ...ALLERGY, modifierExtension: [] }));
		none(docOf(ALLERGY), ALLERGY as unknown as FhirResource);
	});
});

describe('editEntry', () => {
	it.each(IG_FIXTURES.filter((f) => f !== 'bundle-no-info-required-sections'))(
		'changes nothing in %s but the entry and its section',
		(name) => {
			const doc = exampleDoc(name);
			const raw = exampleText(name);
			const before = JSON.stringify(doc.bundle);
			const section = doc.sections.find((s) => s.key === 'allergies')!;
			const target = section.entries[0].resource as EditableEntry;
			const at = doc.bundle.entry!.findIndex((e) => e.resource === target);
			const result = editEntry(doc, raw, target, { criticality: 'low' }, NOTE);
			expect(JSON.stringify(doc.bundle)).toBe(before);
			expect(JSON.parse(result.rawJson)).toEqual(result.data);

			const after = result.data as Bundle;
			const expected = JSON.parse(raw) as Bundle;
			const entry = expected.entry![at].resource as EditableEntry & { criticality?: string };
			entry.criticality = 'low';
			entry.meta = { ...entry.meta, security: [PATIENT_ASSERTED] };
			delete entry.text;
			delete (entry as { asserter?: unknown }).asserter;
			const position = doc.composition.section!.indexOf(section.section!);
			const composition = (b: Bundle) =>
				b.entry![0].resource as unknown as { section: { text?: unknown }[] };
			composition(expected).section[position].text = composition(after).section[position].text;
			expected.identifier = after.identifier;
			expected.timestamp = after.timestamp;
			expect(after).toEqual(expected);
		}
	);

	it('keeps every written digit', () => {
		const doc = docOf(CONDITION, [{ resourceType: 'Observation', id: 'o', valueInteger: 7 }]);
		const raw = JSON.stringify(doc.bundle).replace('"valueInteger":7', '"valueInteger":7.00');
		expect(editEntry(doc, raw, entryOf(doc), { onset: '2019' }, NOTE).rawJson).toContain('7.00');
	});

	it('says in the data, on screen and in exports that the patient stated it', () => {
		let doc = edited(docOf(ALLERGY), { criticality: 'low' });
		expect(entryOf(doc).meta!.security).toEqual([PATIENT_ASSERTED]);
		expect(entryOf(doc)).not.toHaveProperty('asserter');
		expect(entryOf(doc)).toHaveProperty('recorder');
		expect(entryOf(doc)).not.toHaveProperty('text');
		doc = edited(doc, { criticality: 'high' });
		expect(entryOf(doc).meta!.security).toHaveLength(1);
		expect(sectionModels(doc.sections[0], doc, ctx)[0].sourceLabel).toBe('Stated by the patient');
		expect(exportMarkdown(doc, ctx)).toContain('Stated by the patient');
		expect(exportMarkdown(docOf(ALLERGY), ctx)).not.toContain('Stated by the patient');
	});

	it('drops the old code with the old name, wherever it was said', () => {
		const doc = edited(docOf(ALLERGY), { name: 'Test resin' });
		expect(entryOf(doc)).toMatchObject({ code: { text: 'Test resin' } });
		expect(JSON.stringify(doc.bundle)).not.toMatch(/Test pollen|Old pollen|snomed/);
		expect(doc.composition.section![0].entry![0].display).toBe('Test resin');
		expect(entryOf(edited(docOf(CONDITION), { name: 'Other' }))).toMatchObject({
			code: { text: 'Other' }
		});
	});

	it('edits, adds and removes the reaction', () => {
		expect(
			entryOf(edited(docOf(ALLERGY), { reaction: 'Test itch', severity: 'mild' }))
		).toMatchObject({ reaction: [{ manifestation: [{ text: 'Test itch' }], severity: 'mild' }] });
		expect(entryOf(edited(docOf(ALLERGY), { severity: '' }))).toMatchObject({
			reaction: [{ manifestation: [{ text: 'Test hives' }] }]
		});
		const cleared = { reaction: '', severity: '' } as const;
		// The substance was never shown, so clearing the reaction keeps it.
		expect(entryOf(edited(docOf(ALLERGY), cleared))).toMatchObject({
			reaction: [{ substance: { text: 'Old pollen' } }]
		});
		expect(JSON.stringify(entryOf(edited(docOf(ALLERGY), cleared)))).not.toContain('Test hives');
		const unnamed = { ...ALLERGY, reaction: [{ manifestation: [{ text: 'Test hives' }] }] };
		expect(entryOf(edited(docOf(unnamed), cleared))).not.toHaveProperty('reaction');
		expect(
			entryOf(edited(docOf({ resourceType: 'AllergyIntolerance' }), { reaction: 'Test itch' }))
		).toMatchObject({ reaction: [{ manifestation: [{ text: 'Test itch' }] }] });
	});

	it.each([ALLERGY, CONDITION])('gives an entry made in error no clinical status', (entry) => {
		const wrong = edited(docOf(entry), { verificationStatus: 'entered-in-error' });
		expect(entryOf(wrong)).not.toHaveProperty('clinicalStatus');
		expect(sectionModels(wrong.sections[0], wrong, ctx)[0].enteredInError).toBe(true);
		const right = edited(wrong, { verificationStatus: 'confirmed', clinicalStatus: 'resolved' });
		expect(sectionModels(right.sections[0], right, ctx)[0]).toMatchObject({
			clinicalStatus: 'resolved',
			verificationStatus: 'confirmed'
		});
	});

	it('edits and clears dates', () => {
		expect(
			entryOf(
				edited(docOf(CONDITION), { clinicalStatus: 'resolved', onset: '', abatement: '2021' })
			)
		).toMatchObject({ abatementDateTime: '2021' });
		expect(entryOf(edited(docOf(CONDITION), { onset: '' }))).not.toHaveProperty('onsetDateTime');
	});

	it('replaces a medicine, and drops the old one unless something else uses it', () => {
		const ids = (doc: IpsDocument) => doc.bundle.entry!.map((e) => e.resource?.id);
		const doc = docOf(MEDICINE, [MEDICATION]);
		const after = edited(doc, { name: 'Other medicine' });
		expect(entryOf(after)).toMatchObject({ medicationCodeableConcept: { text: 'Other medicine' } });
		expect(entryOf(after)).not.toHaveProperty('medicationReference');
		expect(ids(doc)).toContain('m');
		expect(ids(after)).not.toContain('m');
		const other = { ...MEDICINE, id: 'other' };
		expect(ids(edited(docOf(MEDICINE, [MEDICATION, other]), { name: 'Other' }))).toContain('m');

		const inside = (more: object[]) =>
			entryOf(
				edited(
					docOf({
						...MEDICINE,
						medicationReference: { reference: '#m' },
						contained: [MEDICATION, ...more]
					}),
					{ name: 'Other' }
				)
			);
		expect(inside([])).not.toHaveProperty('contained');
		expect(inside([{ resourceType: 'Patient', id: 'x' }]).contained).toHaveLength(1);
		expect(
			entryOf(edited(docOf({ ...MEDICINE, medicationReference: undefined }), { name: 'Other' }))
		).toMatchObject({ medicationCodeableConcept: { text: 'Other' } });
	});

	it('edits status, dosage and dates of a medicine', () => {
		const edit = (patch: EntryPatch, more: object = {}) =>
			entryOf(edited(docOf({ ...MEDICINE, ...more }), patch)) as MedicationStatement;
		const stopped = edit({ status: 'stopped', end: '2022' });
		expect(stopped).toMatchObject({
			status: 'stopped',
			effectivePeriod: { start: '2021-02-03', end: '2022' }
		});
		expect(stopped).not.toHaveProperty('statusReason');
		expect(stopped).not.toHaveProperty('informationSource');
		expect(stopped.dosage).toEqual(MEDICINE.dosage);
		expect(edit({ dosage: 'One at night' }).dosage).toEqual([{ text: 'One at night' }]);
		expect(edit({ dosage: '' })).not.toHaveProperty('dosage');

		const absent = { _effectiveDateTime: { extension: [{ valueCode: 'unknown' }] } };
		expect(edit({ start: '' })).toMatchObject(absent);
		expect(edit({ start: '' })).not.toHaveProperty('effectivePeriod');
		const day = { effectivePeriod: undefined, effectiveDateTime: '2020' };
		expect(edit({ effective: '2021' }, day).effectiveDateTime).toBe('2021');
		expect(edit({ effective: '' }, day)).toMatchObject(absent);
		const dated = edit({ start: '2021' }, { effectivePeriod: undefined, ...absent });
		expect(dated.effectivePeriod).toEqual({ start: '2021' });
		expect(dated).not.toHaveProperty('_effectiveDateTime');
	});

	it.each([
		[
			'after the opening tag',
			'<div title="a>b"><p>Old words</p></div>',
			/^<div title="a>b"><p lang/
		],
		['in a new text', undefined, /^<div xmlns="http:\/\/www.w3.org\/1999\/xhtml"><p lang/],
		['in an empty one', '<div/>', /^<div xmlns="http:\/\/www.w3.org\/1999\/xhtml"><p lang/]
	])("puts the note first in the section's text: %s", (_, div, start) => {
		const doc = edited(docOf(CONDITION, [], div ? { status: 'generated', div } : undefined), {
			onset: '2019'
		});
		const text = doc.composition.section![0].text!;
		expect(text.status).toBe('additional');
		expect(text.div).toMatch(start);
		expect(text.div).toContain('Changed &lt;here&gt; &amp; now');
		if (div?.includes('Old')) expect(text.div).toContain('<p>Old words</p></div>');
		expect(sanitizeNarrative(text.div)).toContain('Changed &lt;here&gt; &amp; now');
	});
});

it('keeps the wrong target of a medicine reference intact when renaming', () => {
	const condition = { ...CONDITION, id: 'x' };
	const doc = docOf(
		{ ...MEDICINE, medicationReference: { reference: 'Condition/x', display: 'Test medicine' } },
		[condition]
	);
	expect(values(doc).name).toBe('Test medicine');
	const copy = edited(doc, { name: 'New medicine' });
	expect(copy.resolve('Condition/x')).toEqual(condition);
	expect(values(copy).name).toBe('New medicine');
});

it('only changes displays that name this condition under their own base', () => {
	const doc = docOf(CONDITION);
	const entries = doc.bundle.entry!;
	entries[0].fullUrl = 'https://a.example/Composition/c';
	entries[2].fullUrl = 'https://a.example/Condition/e';
	const other = { reference: 'Condition/e', display: 'Other condition' };
	const source = buildDocument({
		...doc.bundle,
		entry: [
			...entries,
			{ fullUrl: 'https://b.example/Condition/e', resource: { ...CONDITION, id: 'e' } },
			{
				fullUrl: 'https://b.example/Observation/o',
				resource: { resourceType: 'Observation', focus: [other] }
			}
		]
	});
	const changed = edited(source, { name: 'New condition' });
	expect(changed.composition.section![0].entry![0].display).toBe('New condition');
	expect(changed.bundle.entry!.at(-1)?.resource).toMatchObject({ focus: [other] });
});
