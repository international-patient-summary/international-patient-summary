// Schema.org JSON-LD builders for official entity and FAQ markup.

import {
	CODEBERG_REPO,
	GITLAB_REPO,
	SITE_REPO,
	SITE_TITLE,
	SITE_URL,
	SOURCE_REPO
} from './site.js';

const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** Serialize JSON-LD safely for embedding inside a <script> tag. */
export function serializeJsonLd(value) {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/** Official IPS standards referenced across the site. */
export function ipsStandardsEntities() {
	return [
		{
			'@type': 'DefinedTerm',
			name: 'ISO 27269: Health informatics — International patient summary',
			termCode: 'ISO 27269',
			url: 'https://www.iso.org/standard/84639.html'
		},
		{
			'@type': 'DefinedTerm',
			name: 'EN 17269: Health informatics — The International Patient Summary',
			termCode: 'EN 17269',
			url: 'https://standards.cencenelec.eu/'
		},
		{
			'@type': 'CreativeWork',
			name: 'HL7 FHIR International Patient Summary Implementation Guide',
			identifier: 'hl7.fhir.uv.ips',
			url: 'https://hl7.org/fhir/uv/ips/'
		},
		{
			'@type': 'CreativeWork',
			name: 'HL7 CDA International Patient Summary Implementation Guide',
			url: 'https://build.fhir.org/ig/HL7/CDA-IPS/'
		},
		{
			'@type': 'DefinedTermSet',
			name: 'SNOMED CT International Patient Summary Terminology',
			url: 'https://www.snomed.org/international-patient-summary-terminology'
		},
		{
			'@type': 'DefinedTerm',
			name: 'LOINC 60591-5 Patient summary Document',
			termCode: '60591-5',
			inDefinedTermSet: 'https://loinc.org/',
			url: 'https://loinc.org/60591-5'
		}
	];
}

export function organizationEntity() {
	return {
		'@type': 'Organization',
		'@id': `${SITE_URL}/#organization`,
		name: SITE_TITLE,
		url: `${SITE_URL}/`,
		sameAs: [SOURCE_REPO, SITE_REPO, CODEBERG_REPO, GITLAB_REPO]
	};
}

/** Authoritative English FAQ markup for English pages. */
export function englishFaqEntity(pageUrl) {
	const items = [
		{
			q: 'What is the International Patient Summary (IPS)?',
			a: 'The International Patient Summary (IPS) is a worldwide standard for a minimal, non-exhaustive, specialty-agnostic, condition-independent electronic health record extract designed primarily for unscheduled and cross-border care.'
		},
		{
			q: 'Which sections are required in an HL7 FHIR IPS?',
			a: 'An HL7 FHIR IPS is a document Bundle whose Composition (LOINC 60591-5) requires three clinical sections: Medication Summary (LOINC 10160-0), Allergies and Intolerances (LOINC 48765-2), and Problem List (LOINC 11450-4).'
		},
		{
			q: 'Which sections are recommended or optional in an IPS?',
			a: 'Recommended sections are Immunizations, History of Procedures, Medical Devices, and Diagnostic Results. Optional sections include Vital Signs, History of Past Illness, Functional Status, Plan of Care, Social History, History of Pregnancy, Advance Directives, Alerts, and Patient Story.'
		},
		{
			q: 'Which international standards define the IPS?',
			a: 'The abstract IPS dataset is defined by CEN EN 17269 and ISO 27269, with implementation guidance in CEN/TS 17288. Encodings are published by HL7 International as the HL7 FHIR IPS Implementation Guide (hl7.fhir.uv.ips) and the HL7 CDA IPS Implementation Guide, using global terminologies including LOINC and the SNOMED CT IPS Terminology.'
		},
		{
			q: 'When should an IPS be used, and when is it not a good fit?',
			a: 'An IPS fits emergency and unplanned care, cross-border exchange, patient-held summaries, national patient summary profiles, and care transitions. It is not a full medical record, a specialty-specific treatment plan, a live single-organisation EHR workflow, or a legal, billing, or insurance record.'
		}
	];
	return {
		'@type': 'FAQPage',
		'@id': `${pageUrl}#faq`,
		inLanguage: 'en',
		mainEntity: items.map(({ q, a }) => ({
			'@type': 'Question',
			name: q,
			acceptedAnswer: {
				'@type': 'Answer',
				text: a
			}
		}))
	};
}

export function homeJsonLd({ title, summary, locales }) {
	const availableLanguage = [...new Set(locales.map((l) => l.code.split('-')[0]))].sort();
	return {
		'@context': 'https://schema.org',
		'@graph': [
			organizationEntity(),
			{
				'@type': 'WebSite',
				'@id': `${SITE_URL}/#website`,
				url: `${SITE_URL}/`,
				name: title || SITE_TITLE,
				description: summary,
				inLanguage: 'en',
				availableLanguage,
				license: LICENSE_URL,
				publisher: { '@id': `${SITE_URL}/#organization` },
				about: ipsStandardsEntities(),
				potentialAction: {
					'@type': 'SearchAction',
					target: {
						'@type': 'EntryPoint',
						urlTemplate: `${SITE_URL}/?q={search_term_string}`
					},
					'query-input': 'required name=search_term_string'
				}
			},
			englishFaqEntity(`${SITE_URL}/`)
		]
	};
}

export function localeJsonLd({ locale, inLanguage, title, summary, sections }) {
	const pageUrl = `${SITE_URL}/${locale}/`;
	const graph = [
		organizationEntity(),
		{
			'@type': 'BreadcrumbList',
			'@id': `${pageUrl}#breadcrumb`,
			itemListElement: [
				{
					'@type': 'ListItem',
					position: 1,
					name: SITE_TITLE,
					item: `${SITE_URL}/`
				},
				{
					'@type': 'ListItem',
					position: 2,
					name: title,
					item: pageUrl
				}
			]
		},
		{
			'@type': 'TechArticle',
			'@id': `${pageUrl}#article`,
			url: pageUrl,
			headline: title,
			description: summary,
			inLanguage,
			isPartOf: { '@id': `${SITE_URL}/#website` },
			publisher: { '@id': `${SITE_URL}/#organization` },
			license: LICENSE_URL,
			about: ipsStandardsEntities(),
			articleSection: sections.map((s) => s.text)
		}
	];
	if (locale.startsWith('en-')) {
		graph.push(englishFaqEntity(pageUrl));
	}
	return {
		'@context': 'https://schema.org',
		'@graph': graph
	};
}

export function aboutJsonLd({ localeCount }) {
	const pageUrl = `${SITE_URL}/about/`;
	return {
		'@context': 'https://schema.org',
		'@graph': [
			organizationEntity(),
			{
				'@type': 'AboutPage',
				'@id': `${pageUrl}#about`,
				url: pageUrl,
				name: `About — ${SITE_TITLE}`,
				inLanguage: 'en',
				isPartOf: { '@id': `${SITE_URL}/#website` },
				about: { '@id': `${SITE_URL}/#organization` },
				mainEntity: {
					'@type': 'SoftwareSourceCode',
					name: SITE_TITLE,
					codeRepository: SOURCE_REPO,
					license: 'https://spdx.org/licenses/CC-BY-SA-4.0.html',
					description: `Open-source one-page introduction to the International Patient Summary in ${localeCount} locales, built with SvelteKit and the Lily Design System.`
				}
			}
		]
	};
}
