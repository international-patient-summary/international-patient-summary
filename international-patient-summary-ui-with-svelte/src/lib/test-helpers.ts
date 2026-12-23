// Test helpers: IG fixtures from static/examples/, hand-made fixtures, and a
// Translate built straight from the locale files with messageformat, so
// unit tests need no Sveltia singleton.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MessageFormat } from 'messageformat';
import { buildDocument } from './fhir/composition.ts';
import type { FormatContext, IpsDocument, Translate } from './fhir/types.ts';
import { parseMessages } from './i18n.ts';

const ROOT = join(import.meta.dirname, '..', '..');

export const IG_FIXTURES = [
	'bundle-minimal',
	'bundle-no-info-required-sections',
	'bundle-ips-all-sections',
	'IPS-examples-Bundle-01',
	'IPS-examples-Bundle-with-immunization'
] as const;

export function exampleText(name: string, ext: 'json' | 'yaml' = 'json'): string {
	return readFileSync(join(ROOT, 'static', 'examples', `${name}.${ext}`), 'utf8');
}

export function exampleJson(name: string): unknown {
	return JSON.parse(exampleText(name));
}

export function fixtureText(name: string): string {
	return readFileSync(join(ROOT, 'src', 'lib', 'fhir', 'fixtures', name), 'utf8');
}

export function exampleDoc(name: string): IpsDocument {
	return buildDocument(exampleJson(name));
}

export function fixtureDoc(name: string): IpsDocument {
	return buildDocument(JSON.parse(fixtureText(name)));
}

/** Fictional repeated sections, with optional extra allergies to force PDF overflow. */
export function repeatedSectionsDoc(extraAllergies = 0): IpsDocument {
	const substances = [
		'Test pollen',
		'Test resin',
		...Array.from({ length: extraAllergies }, (_, i) => `Test material ${i}`)
	];
	const allergies = substances.map((text, i) => ({
		resourceType: 'AllergyIntolerance',
		id: `a${i}`,
		code: { text }
	}));
	const flags = ['Test alert alpha', 'Test alert beta'].map((text, i) => ({
		resourceType: 'Flag',
		id: `f${i}`,
		status: 'active',
		code: { text }
	}));
	const medicines = ['Current test medicine', 'Historical test medicine'].map((text, i) => ({
		resourceType: 'MedicationStatement',
		id: `m${i}`,
		status: i === 0 ? 'active' : 'completed',
		medicationCodeableConcept: { text }
	}));
	function section(code: string, resources: { resourceType: string; id: string }[]) {
		return {
			code: { coding: [{ system: 'http://loinc.org', code }] },
			entry: resources.map((r) => ({ reference: `${r.resourceType}/${r.id}` }))
		};
	}
	const composition = {
		resourceType: 'Composition',
		subject: { reference: 'Patient/test' },
		section: [
			section('48765-2', allergies.slice(0, 1)),
			section('48765-2', allergies.slice(1)),
			...flags.map((resource) => section('104605-1', [resource])),
			...medicines.map((resource) => section('10160-0', [resource]))
		]
	};
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [
			composition,
			{ resourceType: 'Patient', id: 'test' },
			...allergies,
			...flags,
			...medicines
		].map((resource) => ({ resource }))
	});
}

const DIRS: Record<string, string> = {
	'en-US': 'en-us',
	'en-GB': 'en-gb',
	'cy-001': 'cy-001',
	'zh-CN': 'zh-cn'
};

function flatten(o: Record<string, unknown>, p = '', out: Record<string, string> = {}) {
	for (const [k, v] of Object.entries(o))
		if (v && typeof v === 'object') flatten(v as Record<string, unknown>, `${p}${k}.`, out);
		else out[`${p}${k}`] = String(v);
	return out;
}

/** A Translate for one locale, without bidi isolates so assertions read plainly. */
export function translator(locale = 'en-US'): Translate {
	const messages = flatten(
		parseMessages(readFileSync(join(ROOT, 'locales', DIRS[locale], 'messages.yaml'), 'utf8'))
	);
	const cache = new Map<string, MessageFormat>();
	return (key, values) => {
		const source = messages[key];
		if (source === undefined) return key;
		let mf = cache.get(key);
		if (!mf) cache.set(key, (mf = new MessageFormat(locale, source, { bidiIsolation: 'none' })));
		return mf.format(values as Record<string, unknown>);
	};
}

export function context(locale = 'en-US'): FormatContext {
	return { locale, t: translator(locale) };
}

/**
 * bundle-minimal with its allergies section changed: more references (repeats
 * and broken ones allowed), more resources, or the entries replaced.
 */
export function allergiesDoc(change: {
	add?: string[];
	only?: string[];
	resources?: { fullUrl: string; resource: object }[];
	allergy?: object;
	narrative?: string;
}): IpsDocument {
	const bundle = exampleJson('bundle-minimal') as {
		entry: {
			fullUrl: string;
			resource: {
				resourceType: string;
				section?: {
					code: { coding: { code: string }[] };
					entry?: { reference: string }[];
					text?: object;
				}[];
			};
		}[];
	};
	const section = bundle.entry[0].resource.section!.find(
		(s) => s.code.coding[0].code === '48765-2'
	)!;
	const allergy = bundle.entry.find((e) => e.resource.resourceType === 'AllergyIntolerance')!;
	Object.assign(allergy.resource, change.allergy);
	const kept = change.only ?? section.entry!.map((e) => e.reference);
	section.entry = [...kept, ...(change.add ?? [])].map((reference) => ({ reference }));
	if (section.entry.length === 0) delete section.entry;
	if (change.narrative) section.text = { status: 'additional', div: change.narrative };
	bundle.entry.push(...((change.resources as typeof bundle.entry | undefined) ?? []));
	return buildDocument(bundle);
}

/** The reference bundle-minimal's allergies section already holds. */
export function allergyReference(): string {
	const doc = exampleDoc('bundle-minimal');
	return doc.sections.find((s) => s.key === 'allergies')!.entries[0].reference;
}

/** bundle-minimal with a two-severity allergy and a scoped "no known" beside it. */
export function scopedSafetyDoc(): IpsDocument {
	interface Entry {
		fullUrl: string;
		resource: Record<string, unknown> & {
			resourceType: string;
			section?: { code: { coding: { code: string }[] }; entry: { reference: string }[] }[];
		};
	}
	const bundle = exampleJson('bundle-minimal') as { entry: Entry[] };
	const section = bundle.entry[0].resource.section!.find(
		(s) => s.code.coding[0].code === '48765-2'
	)!;
	const allergy = bundle.entry.find((e) => e.resource.resourceType === 'AllergyIntolerance')!;
	allergy.resource.reaction = [
		{ manifestation: [{ text: 'Test hives' }], severity: 'severe' },
		{ manifestation: [{ text: 'Test itch' }], severity: 'mild' }
	];
	section.entry.push({ reference: 'urn:uuid:00000000-0000-4000-8000-0000000000f0' });
	bundle.entry.push({
		fullUrl: 'urn:uuid:00000000-0000-4000-8000-0000000000f0',
		resource: {
			resourceType: 'AllergyIntolerance',
			code: {
				coding: [
					{
						system: 'http://snomed.info/sct',
						code: '429625007',
						display: 'No known food allergy'
					}
				]
			}
		}
	});
	return buildDocument(bundle as never);
}
