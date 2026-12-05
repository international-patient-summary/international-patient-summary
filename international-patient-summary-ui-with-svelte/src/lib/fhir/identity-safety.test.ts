// Who a reference means, and what an emptyReason may claim (spec §6.2, §6.4):
// an ambiguous reference resolves to nobody, a Composition's contained
// resources resolve, and only list-empty-reason codes can state an absence.
import { describe, expect, it } from 'vitest';
import type { Bundle } from 'fhir/r4';
import { indexBundle } from './bundle.ts';
import { buildDocument, DocumentError } from './composition.ts';
import { stateLabel } from './models.ts';
import { listingOf } from '../service/service.ts';
import { context } from '../test-helpers.ts';

const BASE_A = 'https://a.example/fhir';
const BASE_B = 'https://b.example/fhir';
const LIST_EMPTY = 'http://terminology.hl7.org/CodeSystem/list-empty-reason';

const patient = (base: string, family: string) => ({
	fullUrl: `${base}/Patient/7`,
	resource: { resourceType: 'Patient', id: '7', name: [{ family }] }
});

function bundle(subject: string, patients: object[], composition: object = {}) {
	return {
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			{
				fullUrl: 'urn:uuid:c',
				resource: {
					resourceType: 'Composition',
					type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
					subject: { reference: subject },
					...composition
				}
			},
			...patients
		]
	};
}

const both = [patient(BASE_A, 'Alpha'), patient(BASE_B, 'Beta')];

describe.each([
	['A first', both],
	['B first', [...both].reverse()]
])('a reference two entries could mean, %s', (_, patients) => {
	it('is not resolved, so the document is refused and the list names nobody', () => {
		const data = bundle('Patient/7', patients);
		expect(() => buildDocument(data)).toThrow(DocumentError);
		expect(listingOf('id', data).patient).toBeUndefined();
	});

	it('resolves when it is exact', () => {
		const doc = buildDocument(bundle(`${BASE_B}/Patient/7`, patients));
		expect(doc.patient).toMatchObject({ name: [{ family: 'Beta' }] });
	});

	it('resolves a nested reference under the referring resource’s own base', () => {
		const role = {
			resourceType: 'PractitionerRole' as const,
			id: 'r',
			practitioner: { reference: 'Patient/7' }
		};
		const doc = buildDocument(
			bundle(`${BASE_A}/Patient/7`, [
				...patients,
				{ fullUrl: `${BASE_B}/PractitionerRole/r`, resource: role }
			])
		);
		const found = doc.resolve(`${BASE_B}/PractitionerRole/r`)!;
		expect(doc.resolve('Patient/7', undefined, found)).toMatchObject({
			name: [{ family: 'Beta' }]
		});
	});
});

it('leaves two entries under one fullUrl unresolved', () => {
	const index = indexBundle(
		bundle('x', [patient(BASE_A, 'Alpha'), patient(BASE_A, 'Other')]) as unknown as Bundle
	);
	expect(index.resolve(`${BASE_A}/Patient/7`)).toBeUndefined();
});

it('resolves a patient and an allergy contained in the Composition', () => {
	const doc = buildDocument(
		bundle('#p', [], {
			contained: [
				{ resourceType: 'Patient', id: 'p', name: [{ family: 'Inside' }] },
				{
					resourceType: 'AllergyIntolerance',
					id: 'a',
					criticality: 'high',
					code: { text: 'Test penicillin' }
				}
			],
			section: [
				{
					code: { coding: [{ system: 'http://loinc.org', code: '48765-2' }] },
					entry: [{ reference: '#a' }]
				}
			]
		})
	);
	expect(doc.patient).toMatchObject({ name: [{ family: 'Inside' }] });
	const allergies = doc.sections.find((s) => s.key === 'allergies')!;
	expect(allergies.state).toBe('known');
	expect(allergies.entries.map((e) => e.resource?.resourceType)).toEqual(['AllergyIntolerance']);
	expect(allergies.unresolved).toEqual([]);
});

const local = { system: 'https://example.org/codes', code: 'nilknown', display: 'Local nil' };
const withheld = { system: LIST_EMPTY, code: 'withheld', display: 'Information Withheld' };

describe.each([
	['local code first', [local, withheld], 'Information Withheld'],
	['standard code first', [withheld, local], 'Information Withheld'],
	['local code only', [local], 'Local nil'],
	['systemless code only', [{ code: 'nilknown' }], 'nilknown']
])('an emptyReason with the %s', (_, coding, words) => {
	it('never claims that none is known, and keeps the source’s words', () => {
		const doc = buildDocument(
			bundle('urn:uuid:p', [{ fullUrl: 'urn:uuid:p', resource: { resourceType: 'Patient' } }], {
				section: [
					{
						code: { coding: [{ system: 'http://loinc.org', code: '48765-2' }] },
						emptyReason: { coding }
					}
				]
			})
		);
		const section = doc.sections.find((s) => s.key === 'allergies')!;
		expect(section.state).toBe('unavailable');
		const label = stateLabel(section, context().t);
		expect(label).toContain(words);
		expect(label).not.toContain('None known');
	});
});
