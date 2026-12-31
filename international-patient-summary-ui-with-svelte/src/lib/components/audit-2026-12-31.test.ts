// Code audit of 2026-12-31, findings 02 and 34, on screen. All data is fictional.
import { render } from '@testing-library/svelte';
import { locale, waitLocale } from '@sveltia/i18n';
import { beforeAll, describe, expect, it } from 'vitest';
import PatientBanner from './PatientBanner.svelte';
import Viewer from './Viewer.svelte';
import { buildDocument } from '../fhir/composition.ts';
import { loadText } from '../fhir/load.ts';
import { setupI18n } from '../i18n.ts';
import { viewer } from '../state.svelte.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

const text = (el: Element) =>
	(el.textContent ?? '').replace(/[\u{2066}-\u{2069}]/gu, '').replace(/\s+/g, ' ');

function docOf(code: string, resources: { resourceType: string; id: string }[]) {
	const composition = {
		resourceType: 'Composition',
		subject: { reference: 'Patient/p' },
		section: [
			{
				code: { coding: [{ system: 'http://loinc.org', code }] },
				entry: resources.map((r) => ({ reference: `${r.resourceType}/${r.id}` }))
			}
		]
	};
	return buildDocument({
		resourceType: 'Bundle',
		type: 'document',
		entry: [composition, { resourceType: 'Patient', id: 'p' }, ...resources].map((resource) => ({
			resource
		}))
	});
}

describe('02 do not perform, on screen', () => {
	const refused = {
		resourceType: 'ServiceRequest',
		id: 's',
		status: 'active',
		doNotPerform: true,
		code: { text: 'Test transfusion' }
	};
	it.each([
		['the plan of care', '18776-5'],
		['the procedure timeline and list', '47519-4'],
		['the alerts, in the banner too', '104605-1']
	])('is said in words in %s', (_, code) => {
		const doc = docOf(code, [refused]);
		const { container } = render(Viewer, { doc });
		expect(text(container.querySelector('.ips-section')!)).toContain('Do not do');
		if (code === '104605-1')
			expect(text(render(PatientBanner, { doc }).container)).toContain('Do not do');
	});
});

describe('12 a part that could not be read, on screen', () => {
	it('is said beside the entry and in the banner', () => {
		const doc = docOf('48765-2', [
			{
				resourceType: 'AllergyIntolerance',
				id: 'a',
				code: { text: 'Test pollen' },
				verificationStatus: { coding: { code: 'entered-in-error' } }
			} as { resourceType: string; id: string }
		]);
		for (const { container } of [render(Viewer, { doc }), render(PatientBanner, { doc })])
			expect(text(container)).toContain('Part of this entry could not be read');
	});
});

describe('34 load errors', () => {
	it.each(['[Zzyzx', 'resourceType: Bundle\nname: "Zzyzx\n  - [', 'a: *Zzyzx'])(
		'never quote the document: %s',
		(source) => {
			let failure: unknown;
			try {
				loadText(source);
			} catch (error) {
				failure = error;
			}
			expect(failure).toBeDefined();
			viewer.fail(failure);
			expect(viewer.errors[0].key).toMatch(/^load\.errors\./);
			expect(JSON.stringify(viewer.errors)).not.toContain('Zzyzx');
		}
	);
	it('does not call a reading fault a JSON or YAML one', () => {
		viewer.fail(new TypeError('Zzyzx is not iterable'));
		expect(viewer.errors).toEqual([{ key: 'load.errors.unreadable' }]);
	});
});
