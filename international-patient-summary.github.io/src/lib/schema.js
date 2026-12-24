// Schema.org JSON-LD builders: only what the page itself shows or is.

import { FAQ } from './faq.js';
import {
	CODEFLOE_REPO,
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
		sameAs: [SOURCE_REPO, SITE_REPO, CODEFLOE_REPO, GITLAB_REPO]
	};
}

/** The questions the About page shows (faq.js), for the page that shows them only. */
export function faqEntity(pageUrl) {
	return {
		'@type': 'FAQPage',
		'@id': `${pageUrl}#faq`,
		url: pageUrl,
		inLanguage: 'en',
		isPartOf: { '@id': `${SITE_URL}/#website` },
		mainEntity: FAQ.map(({ question, answer }) => ({
			'@type': 'Question',
			name: question,
			acceptedAnswer: { '@type': 'Answer', text: answer }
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
			}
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
			},
			faqEntity(pageUrl)
		]
	};
}
