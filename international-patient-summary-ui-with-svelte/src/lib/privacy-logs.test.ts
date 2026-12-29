// Q3 (spec §5): patient data is never logged or quoted in errors.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportJson } from './export/json.ts';
import { exportMarkdown } from './export/markdown.ts';
import { exportYaml } from './export/yaml.ts';
import { LoadError, parseText } from './fhir/parse.ts';
import { RemoteSession } from './remote.svelte.ts';
import { viewer } from './state.svelte.ts';
import { context } from './test-helpers.ts';

const CANARIES = ['CanaryFamilyName', 'CANARY-ID-998877', 'CanaryAllergen', '9876.5400'];

const CANARY_BUNDLE = `{
  "resourceType": "Bundle",
  "type": "document",
  "entry": [
    {
      "fullUrl": "urn:uuid:c",
      "resource": {
        "resourceType": "Composition",
        "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
        "subject": { "reference": "urn:uuid:p" },
        "section": [
          {
            "code": { "coding": [{ "system": "http://loinc.org", "code": "48765-2" }] },
            "entry": [{ "reference": "urn:uuid:a" }]
          },
          {
            "code": { "coding": [{ "system": "http://loinc.org", "code": "30954-2" }] },
            "entry": [{ "reference": "urn:uuid:o" }]
          }
        ]
      }
    },
    {
      "fullUrl": "urn:uuid:p",
      "resource": {
        "resourceType": "Patient",
        "name": [{ "family": "CanaryFamilyName" }],
        "identifier": [{ "system": "urn:example", "value": "CANARY-ID-998877" }]
      }
    },
    {
      "fullUrl": "urn:uuid:a",
      "resource": {
        "resourceType": "AllergyIntolerance",
        "criticality": "high",
        "code": { "text": "CanaryAllergen" },
        "patient": { "reference": "urn:uuid:p" }
      }
    },
    {
      "fullUrl": "urn:uuid:o",
      "resource": {
        "resourceType": "Observation",
        "status": "final",
        "code": { "text": "Glucose" },
        "valueQuantity": { "value": 9876.5400, "unit": "mg/dL" }
      }
    }
  ]
}`;

describe('no patient data in console logs or error messages (Q3)', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		viewer.clear();
	});

	it('never logs or quotes patient data across load, check, export and remote errors', async () => {
		const logged: string[] = [];
		for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
			vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
				logged.push(args.map(String).join(' '));
			});
		}

		vi.spyOn(process, 'emitWarning').mockImplementation((warning) => {
			logged.push(String(warning));
		});
		expect(() =>
			parseText('? { family: CanaryFamilyName }\n: value', { filename: 'canary.yaml' })
		).toThrow(LoadError);

		const parsed = parseText(CANARY_BUNDLE, { filename: 'canary.json' });
		expect(viewer.open({ ...parsed, source: { kind: 'text' } })).toBe(true);
		const doc = viewer.doc!;
		exportJson(doc.bundle, viewer.loaded?.rawJson);
		exportYaml(doc.bundle, 'YAML', viewer.loaded?.rawJson);
		exportMarkdown(doc, context('en-US'), { now: new Date(0) });

		const errorTexts: string[] = [];
		for (const bad of [
			`{ "patient": "${CANARIES.join(' ')}", `,
			`patient: ${CANARIES[0]}\npatient: ${CANARIES[1]}\n`
		]) {
			try {
				parseText(bad);
			} catch (error) {
				if (error instanceof LoadError) {
					errorTexts.push(error.key, JSON.stringify(error.values ?? {}));
				}
			}
		}

		const nonDoc = CANARY_BUNDLE.replace('"document"', '"collection"');
		expect(viewer.open({ ...parseText(nonDoc), source: { kind: 'text' } })).toBe(false);
		errorTexts.push(JSON.stringify(viewer.errors));

		const remote = new RemoteSession({ serviceUrl: 'http://localhost:1241' }, async () => {
			return new Response(JSON.stringify({ code: 'no_subject' }), {
				status: 422,
				headers: { 'content-type': 'application/json' }
			});
		});
		await remote.signIn(`ips_${'a'.repeat(32)}_${'b'.repeat(62)}`);
		await remote.save({ data: JSON.parse(CANARY_BUNDLE), rawJson: CANARY_BUNDLE });
		errorTexts.push(String(remote.error), String(remote.saveResult?.error));

		expect(logged).toEqual([]);
		const combined = errorTexts.join('\n');
		for (const canary of CANARIES) {
			expect(combined).not.toContain(canary);
		}
	});
});
