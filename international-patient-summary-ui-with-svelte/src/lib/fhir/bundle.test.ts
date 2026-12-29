import { describe, expect, it } from 'vitest';
import { indexBundle, typeIdOf } from './bundle.ts';
import type { Bundle } from 'fhir/r4';

describe('indexBundle', () => {
	const bundle = {
		resourceType: 'Bundle',
		entry: [
			null,
			{ resource: 'not an object' },
			{ fullUrl: 'urn:uuid:1', resource: { resourceType: 'Patient', id: 'p1' } },
			// A second resource of the same type and id: the pair is ambiguous.
			{ fullUrl: 'urn:uuid:2', resource: { resourceType: 'Patient', id: 'p1', active: true } },
			// No id, found by an absolute URL naming its type and id.
			{
				fullUrl: 'https://example.org/fhir/Condition/c9',
				resource: { resourceType: 'Condition' }
			},
			{ fullUrl: 7, resource: { resourceType: 'Observation', id: 'o1' } }
		]
	} as unknown as Bundle;

	it('finds resources by full URL, type and id, and by a URL that names them', () => {
		const index = indexBundle(bundle);
		expect(index.resolve('urn:uuid:1')?.resource).toMatchObject({ id: 'p1' });
		expect(index.resolve('Patient/p1')).toBeUndefined();
		expect(index.resolve('Condition/c9')?.resource).toMatchObject({ resourceType: 'Condition' });
		expect(index.resolve('Observation/o1')?.fullUrl).toBeUndefined();
		expect(index.resolve('Patient/none')).toBeUndefined();
		expect(index.resolve(undefined)).toBeUndefined();
		expect(index.resolve(42 as unknown as string)).toBeUndefined();
	});

	it('reads a type and id from a reference', () => {
		expect(typeIdOf('https://x.org/fhir/Patient/1/_history/2')).toBe('Patient/1');
		expect(typeIdOf('urn:uuid:1')).toBeUndefined();
	});

	it('resolves relative references against the referring entry base and never mismatches absolute URLs', () => {
		const multiBase = {
			resourceType: 'Bundle',
			entry: [
				{
					fullUrl: 'https://server-a.example/fhir/Patient/7',
					resource: { resourceType: 'Patient', id: '7', meta: { versionId: '1' } }
				},
				{
					fullUrl: 'https://server-b.example/fhir/Patient/7',
					resource: { resourceType: 'Patient', id: '7', meta: { versionId: '2' } }
				}
			]
		} as unknown as Bundle;
		const index = indexBundle(multiBase);
		expect(index.resolve('Patient/7', 'https://server-b.example/fhir/Composition/1')?.fullUrl).toBe(
			'https://server-b.example/fhir/Patient/7'
		);
		expect(index.resolve('https://server-c.example/fhir/Patient/7')).toBeUndefined();
		expect(index.resolve('Patient/7/_history/2')?.fullUrl).toBe(
			'https://server-b.example/fhir/Patient/7'
		);
		expect(index.resolve('Patient/7/_history/99')).toBeUndefined();
	});

	it('keeps siblings and relative references under their own container', () => {
		const role = { resourceType: 'PractitionerRole', id: 'role' } as const;
		const own = { resourceType: 'Practitioner', id: 'p' };
		const unrelated = { resourceType: 'Practitioner', id: 'p' };
		const index = indexBundle({
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					fullUrl: 'https://one.example/Composition/a',
					resource: { resourceType: 'Composition', contained: [null, role, own] }
				},
				{
					fullUrl: 'https://two.example/Composition/b',
					resource: { resourceType: 'Composition', contained: [unrelated] }
				},
				{
					fullUrl: 'https://one.example/Organization/o',
					resource: { resourceType: 'Organization', id: 'o', name: 'Local' }
				},
				{
					fullUrl: 'https://two.example/Organization/o',
					resource: { resourceType: 'Organization', id: 'o', name: 'Different' }
				}
			]
		} as unknown as Bundle);
		expect(index.resolve('#p', undefined, role)?.resource).toBe(own);
		expect(index.resolve('Organization/o', undefined, role)?.resource).toMatchObject({
			name: 'Local'
		});
	});

	it('resolves contained #id references against the referring resource', () => {
		const index = indexBundle(bundle);
		const parent = {
			resourceType: 'MedicationStatement',
			id: 'ms1',
			contained: [{ resourceType: 'Medication', id: 'med1', code: { text: 'Aspirin' } }]
		} as unknown as import('fhir/r4').FhirResource;
		expect(index.resolve('#med1', 'urn:uuid:ms1', parent)?.resource).toMatchObject({
			resourceType: 'Medication',
			id: 'med1'
		});
		expect(index.resolve('#missing', 'urn:uuid:ms1', parent)).toBeUndefined();
		expect(index.resolve('#med1')).toBeUndefined();
	});

	it('resolves contextual base-URL versions and ignores non-Type/id or mismatched versions', () => {
		const versionedBundle = {
			resourceType: 'Bundle',
			type: 'document',
			entry: [
				{
					fullUrl: 'https://a.example/fhir/Patient/7',
					resource: { resourceType: 'Patient', id: '7', meta: { versionId: '1' } }
				},
				{
					fullUrl: 'https://a.example/fhir/Patient/7',
					resource: { resourceType: 'Patient', id: '7', meta: { versionId: '2' } }
				}
			]
		} as unknown as import('fhir/r4').Bundle;
		const index = indexBundle(versionedBundle);
		expect(
			index.resolve('Patient/7/_history/2', 'https://a.example/fhir/Composition/1')?.resource.meta
				?.versionId
		).toBe('2');
		expect(index.resolve('https://a.example/fhir/Patient/7/_history/99')).toBeUndefined();
		expect(index.resolve('not-a-reference')).toBeUndefined();
	});
});
