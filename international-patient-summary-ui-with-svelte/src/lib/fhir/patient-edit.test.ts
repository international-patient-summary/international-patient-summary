// Editing the patient details (spec §6.11).
import { describe, expect, it } from 'vitest';
import type { Bundle, Patient } from 'fhir/r4';
import { exportMarkdown } from '../export/markdown.ts';
import { buildDocument } from './composition.ts';
import { editPatient, patientFields, type PatientPatch } from './patient-edit.ts';
import { context, exampleJson, exampleText, IG_FIXTURES } from '../test-helpers.ts';

/** A document whose patient is `patient`, with `more` on the Bundle and Composition. */
function bundle(patient: object, more: object = {}, composition: object = {}) {
	return {
		resourceType: 'Bundle',
		type: 'document',
		...more,
		entry: [
			{
				fullUrl: 'urn:uuid:c',
				resource: {
					resourceType: 'Composition',
					subject: { reference: 'Patient/p', display: 'Old Name' },
					...composition
				}
			},
			{ resource: { resourceType: 'Patient', id: 'p', ...patient } },
			{
				resource: {
					resourceType: 'Condition',
					subject: { reference: 'Patient/p', display: 'Old Name' },
					recorder: { reference: 'Practitioner/d', display: 'Dr Other' },
					asserter: { reference: '#x', display: 'Contained person' }
				}
			}
		]
	};
}

function edited(patient: object, patch: PatientPatch): Patient {
	return buildDocument(editPatient(bundle(patient), undefined, patch).data).patient!;
}

const values = (patient: object) =>
	Object.fromEntries(
		patientFields({ resourceType: 'Patient', ...patient } as Patient).map((f) => [f.key, f.value])
	);

describe('patientFields', () => {
	it('offers the shown name, birth date, gender and each contact', () => {
		const patient = {
			name: [
				{ use: 'old', family: 'Before' },
				{ use: 'official', family: 'Rivera', given: ['Sam', 'Lee'] }
			],
			birthDate: '1972-05',
			gender: 'other',
			telecom: [
				{ system: 'phone', value: '1' },
				{ system: 'fax' },
				{ system: 'phone', value: '2' },
				{ system: 'other', value: '3' }
			]
		};
		expect(values(patient)).toEqual({
			given: 'Sam Lee',
			family: 'Rivera',
			birthDate: '1972-05',
			gender: 'other',
			'telecom.0': '1',
			'telecom.2': '2',
			'telecom.3': '3',
			email: ''
		});
		const numbers = patientFields({ resourceType: 'Patient', ...patient } as Patient)
			.filter((f) => f.number)
			.map((f) => [f.key, f.number]);
		expect(numbers).toEqual([
			['telecom.0', 1],
			['telecom.2', 2]
		]);
	});

	it('offers one name field for a name that is only text, and empty fields for no details', () => {
		expect(values({ name: [{ text: 'Sam Rivera' }] })).toMatchObject({ name: 'Sam Rivera' });
		expect(values({})).toEqual({
			given: '',
			family: '',
			birthDate: '',
			gender: '',
			phone: '',
			email: ''
		});
	});
});

describe('editPatient', () => {
	it.each(IG_FIXTURES)('changes nothing in %s but what the edit touches', (name) => {
		const text = exampleText(name);
		const source = exampleJson(name) as Bundle;
		const before = JSON.stringify(source);
		const result = editPatient(source, text, { birthDate: '1980-02-03' });
		expect(JSON.stringify(source)).toBe(before);
		expect(JSON.parse(result.rawJson)).toEqual(result.data);

		const after = result.data as Bundle;
		const expected = JSON.parse(text) as Bundle;
		const patient = buildDocument(expected).patient!;
		patient.birthDate = '1980-02-03';
		delete patient.text;
		expected.identifier = after.identifier;
		expected.timestamp = after.timestamp;
		expect(after).toEqual(expected);
		expect(after.identifier).not.toEqual(source.identifier);
	});

	it('keeps every written digit, and the contacts and names it was not given', () => {
		const raw = JSON.stringify(
			bundle({ name: [{ family: 'Rivera' }], telecom: [{ system: 'phone', value: '1' }] })
		).replace('"Condition",', '"Condition","x":4.00,"y":0.12345678901234567890,"z":1e-21,');
		const result = editPatient(JSON.parse(raw), raw, { gender: 'female' });
		for (const digits of ['"x":4.00', '"y":0.12345678901234567890', '"z":1e-21'])
			expect(result.rawJson).toContain(digits);
		expect(buildDocument(result.data).patient).toMatchObject({
			name: [{ family: 'Rivera' }],
			telecom: [{ system: 'phone', value: '1' }],
			gender: 'female'
		});
	});

	it('changes the name shown, drops its old whole text, and leaves the others', () => {
		const old = { use: 'maiden', family: 'Before' };
		const name = {
			use: 'official',
			text: 'Dr Sam Rivera',
			prefix: ['Dr'],
			given: ['Sam'],
			family: 'Rivera',
			_family: { extension: [] }
		};
		expect(edited({ name: [old, name] }, { family: 'Stone' }).name).toEqual([
			old,
			{ use: 'official', prefix: ['Dr'], given: ['Sam'], family: 'Stone' }
		]);
	});

	it.each([
		[['Sam', 'Lee'], 'Sam Jo', ['Sam', 'Jo']],
		[['Mary Ann'], 'Mary Anne', ['Mary Anne']],
		[['Mary Ann'], '', undefined]
	])('reads the given names %j edited to "%s"', (given, value, expected) => {
		const patient = edited({ name: [{ given, family: 'Rivera' }] }, { given: value });
		expect(patient.name![0].given).toEqual(expected);
	});

	it('edits a name that is only text, and adds one where there was none', () => {
		expect(edited({ name: [{ text: 'Sam' }] }, { name: 'Jo' }).name).toEqual([{ text: 'Jo' }]);
		expect(edited({}, { given: 'Jo', family: 'Stone' }).name).toEqual([
			{ given: ['Jo'], family: 'Stone' }
		]);
	});

	it('edits the whole name when its text says more than its parts', () => {
		const name = { text: 'Sam Lee Rivera', given: ['Sam'], family: 'Rivera' };
		expect(values({ name: [name] })).toMatchObject({ name: 'Sam Lee Rivera' });
		expect(edited({ name: [name] }, { name: 'Sam Lee Stone' }).name).toEqual([
			{ text: 'Sam Lee Stone' }
		]);
		// A part the text never said is not shown, so it is not removed.
		expect(
			edited({ name: [{ ...name, given: ['Alexis'] }] }, { name: 'Sam Lee Stone' }).name
		).toEqual([{ text: 'Sam Lee Stone', given: ['Alexis'] }]);
		// The same words in another order are the same name.
		expect(values({ name: [{ ...name, text: 'RIVERA, Sam' }] })).toMatchObject({
			given: 'Sam',
			family: 'Rivera'
		});
	});

	it('edits, adds and removes contacts', () => {
		const telecom = [
			{ system: 'phone', value: '1', use: 'home' },
			{ system: 'phone', value: '2' }
		];
		expect(
			edited({ telecom }, { 'telecom.0': '', 'telecom.1': '3', email: 'a@example.org' }).telecom
		).toEqual([
			{ system: 'phone', value: '3' },
			{ system: 'email', value: 'a@example.org' }
		]);
		expect(edited({ telecom: telecom.slice(0, 1) }, { 'telecom.0': '' }).telecom).toBeUndefined();
	});

	it('names the patient anew wherever the document does, and nobody else', () => {
		const result = editPatient(bundle({ name: [{ family: 'Old' }] }), undefined, {
			family: 'New'
		});
		const { entry } = result.data as { entry: { resource: Record<string, unknown> }[] };
		expect(entry[0].resource.subject).toEqual({ reference: 'Patient/p', display: 'New' });
		expect(entry[2].resource).toMatchObject({
			subject: { display: 'New' },
			recorder: { display: 'Dr Other' },
			asserter: { display: 'Contained person' }
		});
	});

	it('edits a patient the Composition contains, with no display to change', () => {
		const contained = [{ resourceType: 'Patient', id: 'in', name: [{ family: 'Inside' }] }];
		const data = bundle({}, {}, { contained, subject: { reference: '#in' } });
		const doc = buildDocument(editPatient(data, undefined, { family: 'New' }).data);
		expect(doc.patient).toMatchObject({ id: 'in', name: [{ family: 'New' }] });
		expect(doc.composition.subject).toEqual({ reference: '#in' });
	});

	it('no longer claims to be the issued document', () => {
		const data = bundle(
			{ text: { status: 'generated', div: '<div>Old Name</div>' } },
			{
				identifier: { system: 'urn:example', value: '1' },
				timestamp: '2020-01-01T00:00:00Z',
				signature: { data: 'c2ln' }
			}
		);
		const result = editPatient(data, undefined, { gender: 'male' }).data as Bundle;
		expect(result.identifier).toEqual({
			system: 'urn:ietf:rfc:3986',
			value: expect.stringMatching(/^urn:uuid:[0-9a-f-]{36}$/)
		});
		expect(Date.parse(result.timestamp!)).toBeGreaterThan(Date.parse('2026-01-01'));
		expect(result.signature).toBeUndefined();
		expect(buildDocument(result).patient!.text).toBeUndefined();
	});
});

it('says in the Markdown export that the details were edited', () => {
	const doc = buildDocument(exampleJson('bundle-minimal'));
	const words = 'This summary was edited after the document was issued';
	expect(exportMarkdown(doc, context())).not.toContain(words);
	expect(exportMarkdown({ ...doc, edited: true }, context())).toContain(words);
});
