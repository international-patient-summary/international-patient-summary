// The backendless tour service (spec §6.8) keeps the backend's contract
// (international-patient-summary-service-with-axum spec §4).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_INPUT_BYTES } from '../fhir/parse.ts';
import { EXAMPLES } from '../examples.ts';
import { checkIps, isServiceId, listingOf, REFUSALS, ServiceError } from './service.ts';
import { TourService } from './tour-service.ts';

const EXAMPLES_DIR = join(import.meta.dirname, '..', '..', '..', 'static', 'examples');
const example = (id: string) =>
	JSON.parse(readFileSync(join(EXAMPLES_DIR, `${id}.json`), 'utf8')) as Record<string, unknown>;

function minimal(): Record<string, unknown> {
	return {
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			{
				resource: {
					resourceType: 'Composition',
					type: { coding: [{ system: 'http://loinc.org', code: '60591-5' }] },
					subject: { reference: 'urn:uuid:2' }
				}
			}
		]
	};
}

describe('checkIps mirrors the backend check', () => {
	it('accepts every bundled example', () => {
		for (const id of EXAMPLES) expect(checkIps(example(id)), id).toBeUndefined();
	});

	it('refuses in the backend order, with its codes', () => {
		expect(checkIps([])).toBe('not_a_bundle');
		expect(checkIps({ ...minimal(), type: 'collection' })).toBe('not_a_document');
		expect(checkIps({ ...minimal(), entry: [] })).toBe('no_composition');
		const other = minimal();
		(other.entry as { resource: { type: unknown } }[])[0].resource.type = {
			coding: [{ system: 'http://loinc.org', code: '34133-9' }]
		};
		expect(checkIps(other)).toBe('not_a_patient_summary');
		const anonymous = minimal();
		(anonymous.entry as { resource: { subject: unknown } }[])[0].resource.subject = {
			reference: ' '
		};
		expect(checkIps(anonymous)).toBe('no_subject');
		const scalarSubject = minimal();
		(scalarSubject.entry as { resource: { subject: unknown } }[])[0].resource.subject = 'Patient/1';
		expect(checkIps(scalarSubject)).toBe('no_subject');
	});

	it('handles edge-case bundles in listingOf', () => {
		expect(listingOf('id-1', {})).toEqual({
			id: 'id-1',
			title: undefined,
			date: undefined,
			patient: undefined
		});
		expect(
			listingOf('id-2', {
				resourceType: 'Bundle',
				entry: [
					{
						fullUrl: 'https://a.example/fhir/Composition/1',
						resource: {
							resourceType: 'Composition',
							title: 'Summary',
							subject: { reference: 'Practitioner/1' }
						}
					},
					{
						fullUrl: 'https://a.example/fhir/Practitioner/1',
						resource: { resourceType: 'Practitioner', name: [{ text: 'Dr A' }] }
					}
				]
			})
		).toEqual({
			id: 'id-2',
			title: 'Summary',
			date: undefined,
			patient: undefined
		});
	});

	it('names five refusals, each with a pointer', () => {
		expect(REFUSALS.map(([code]) => code)).toEqual([
			'not_a_bundle',
			'not_a_document',
			'no_composition',
			'not_a_patient_summary',
			'no_subject'
		]);
		for (const [, pointer] of REFUSALS) expect(pointer.startsWith('#/')).toBe(true);
	});
});

describe('TourService', () => {
	it('stores, lists, reads and deletes, writing the id into Bundle.id', async () => {
		const service = new TourService();
		const sent = example('IPS-examples-Bundle-01');
		const { id, bundle } = await service.create(sent);
		expect(isServiceId(id)).toBe(true);
		expect(bundle).toEqual({ ...sent, id });
		expect(await service.list()).toHaveLength(1);
		expect((await service.read(id)).bundle).toEqual({ ...sent, id });
		await service.remove(id);
		expect(await service.list()).toEqual([]);
		await expect(service.read(id)).rejects.toMatchObject({ status: 404 });
		await expect(service.remove(id)).rejects.toMatchObject({ status: 404 });
	});

	it('checks the written JSON before accepting a tour document', async () => {
		const service = new TourService();
		for (const source of ['{"a":"\\ud800"}', '['.repeat(128) + ']'.repeat(128)]) {
			await expect(service.create(minimal(), source)).rejects.toMatchObject({
				status: 400,
				code: 'invalid_json'
			});
		}
		await expect(service.create(minimal(), ' '.repeat(MAX_INPUT_BYTES + 1))).rejects.toMatchObject({
			status: 413
		});
		expect(await service.list()).toEqual([]);
	});

	it('refuses NUL in keys and values before the IPS check and keeps literal backslashes', async () => {
		const service = new TourService();
		for (const input of [{ 'x\0': true }, { x: ['\0'] }]) {
			await expect(service.create(input)).rejects.toMatchObject({
				status: 400,
				code: 'invalid_json'
			});
		}
		const document = { ...minimal(), note: '\\u0000' };
		const { bundle } = await service.create({}, JSON.stringify(document));
		expect(bundle).toMatchObject(document);
	});

	it('measures the stored UTF-8 bytes again after assigning an id', async () => {
		const service = new TourService();
		const document = { ...minimal(), padding: '' };
		const remaining = MAX_INPUT_BYTES - JSON.stringify(document).length;
		document.padding = 'é'.repeat(Math.floor(remaining / 2));
		await expect(service.create(document)).rejects.toMatchObject({
			status: 413,
			code: 'payload_too_large'
		});
		expect(await service.list()).toEqual([]);
	});

	it('refuses a non-IPS document with 422, code and pointer', async () => {
		const error = await new TourService().create({ resourceType: 'Patient' }).catch((e) => e);
		expect(error).toBeInstanceOf(ServiceError);
		expect(error).toMatchObject({ status: 422, code: 'not_a_bundle', pointer: '#/resourceType' });
	});

	it('answers 404 for an id it could never issue', async () => {
		const service = new TourService();
		for (const id of ['not-a-uuid', '00000000-0000-0000-0000-000000000000'])
			await expect(service.read(id)).rejects.toMatchObject({ status: 404 });
	});

	it('reads and deletes by either case of the issued UUID', async () => {
		const id = 'a1234567-abcd-4abc-8abc-123456789abc';
		const service = new TourService(() => id);
		const stored = await service.create(minimal());
		expect(await service.read(id.toUpperCase())).toEqual(stored);
		await service.remove(id.toUpperCase());
		await expect(service.read(id)).rejects.toMatchObject({ status: 404 });
	});

	it.each([0, 1])(
		'checks list fields at the byte limit plus %i without changing reads',
		async (extra) => {
			const service = new TourService();
			const title = 'é'.repeat(2048) + 'x'.repeat(extra);
			const date = 'é'.repeat(32) + 'x'.repeat(extra);
			// Include punctuation inside a quoted string and every name in the array.
			const prefix = '[{"family": "A,:", "given": ["B", "C"]}, {"family": ""}]';
			const padding = 'é'.repeat(4000) + 'x'.repeat(8192 - prefix.length - 8000 + extra);
			const name = [{ family: 'A,:', given: ['B', 'C'] }, { family: padding }];
			const doc = minimal();
			const entries = doc.entry as { resource: Record<string, unknown>; fullUrl?: string }[];
			Object.assign(entries[0].resource, { title, date });
			entries.push({ fullUrl: 'urn:uuid:2', resource: { resourceType: 'Patient', name } });
			const { id } = await service.create(doc);
			expect(await service.list()).toEqual([
				{
					id,
					title: extra ? undefined : title,
					date: extra ? undefined : date,
					patient: extra ? undefined : 'B C A,:'
				}
			]);
			expect((await service.read(id)).bundle).toEqual({ ...doc, id });
		}
	);

	it.each([0, 1])('checks a versioned subject at 64 bytes plus %i', async (extra) => {
		const service = new TourService();
		const versionId = 'v'.repeat(64 + extra);
		const doc = minimal();
		const entries = doc.entry as { resource: Record<string, unknown> }[];
		entries[0].resource.subject = { reference: 'Patient/p/_history/' + versionId };
		entries.push({
			resource: {
				resourceType: 'Patient',
				id: 'p',
				meta: { versionId },
				name: [{ family: 'Alpha' }]
			}
		});
		await service.create(doc);
		expect((await service.list())[0].patient).toBe(extra ? undefined : 'Alpha');
		entries[0].resource.subject = { reference: 'Patient/p' };
		await service.create(doc);
		expect((await service.list())[0].patient).toBe('Alpha');
	});

	// S-API-7: what finds the patient is limited in bytes too, and the tour's list must
	// name whom a reader of the backend's subset could name.
	const sized = (prefix: string, suffix: string, bytes: number) => {
		const room = bytes - prefix.length - suffix.length;
		return prefix + 'é'.repeat(Math.floor(room / 2)) + 'x'.repeat(room % 2) + suffix;
	};
	const withSubject = (reference: string, patient: { fullUrl?: string; id?: string }) => {
		const doc = minimal();
		const entries = doc.entry as { fullUrl?: string; resource: Record<string, unknown> }[];
		entries[0].resource.subject = { reference };
		entries.push({
			fullUrl: patient.fullUrl,
			resource: { resourceType: 'Patient', id: patient.id, name: [{ family: 'Alpha' }] }
		});
		return doc;
	};

	it.each([0, 1])('names a patient by a reference of 4,096 bytes plus %i', (extra) => {
		const reference = sized('urn:x:', '', 4096 + extra);
		expect(listingOf('id', withSubject(reference, { fullUrl: reference })).patient).toBe(
			extra ? undefined : 'Alpha'
		);
	});

	it.each([0, 1])('drops a patient fullUrl over 4,096 bytes, here plus %i', (extra) => {
		const fullUrl = sized('https://a.example/', '/Patient/p', 4096 + extra);
		// The id still finds the patient; without one, only the dropped URL could.
		expect(listingOf('id', withSubject('Patient/p', { fullUrl, id: 'p' })).patient).toBe('Alpha');
		expect(listingOf('id', withSubject('Patient/p', { fullUrl })).patient).toBe(
			extra ? undefined : 'Alpha'
		);
	});

	it('lists newest first, with title and date', async () => {
		const service = new TourService();
		await service.create(example('bundle-minimal'));
		const { id } = await service.create(example('IPS-examples-Bundle-01'));
		const [first] = await service.list();
		expect(first.id).toBe(id);
		expect(typeof first.title).toBe('string');
		expect(typeof first.date).toBe('string');
		expect(first.patient, 'the subject is resolved and named').toBeTruthy();
	});

	it('keeps its own copies', async () => {
		const service = new TourService();
		const sent = minimal();
		const { id, bundle } = await service.create(sent);
		sent.type = 'changed';
		bundle.type = 'changed';
		expect((await service.read(id)).bundle.type).toBe('document');
	});
});
