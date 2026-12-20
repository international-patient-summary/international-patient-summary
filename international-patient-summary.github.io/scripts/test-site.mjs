import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { preferredSearchLocales, search, targetFromSearch } from '../src/lib/search.js';
import { aboutJsonLd, homeJsonLd, localeJsonLd, serializeJsonLd } from '../src/lib/schema.js';

const BUILD = process.argv[2] ?? 'build';

test('preferredSearchLocales picks saved, browser, and default locales without duplicates', () => {
	const manifest = {
		version: 2,
		defaultLocale: 'en-001',
		locales: ['ar-001', 'cy-001', 'en-001', 'en-gb', 'fr-001', 'fr-fr']
	};
	assert.deepEqual(preferredSearchLocales(manifest, ['fr-FR', 'en-GB'], 'cy-001'), [
		'cy-001',
		'fr-fr',
		'en-gb',
		'en-001'
	]);
	assert.deepEqual(preferredSearchLocales(manifest, ['en-001'], null), ['en-001']);
	assert.deepEqual(preferredSearchLocales({ locales: [] }, ['fr'], null), []);
});

test('targetFromSearch handles q param and raw query strings', () => {
	assert.equal(targetFromSearch('?q=allergy+list'), 'allergy list');
	assert.equal(targetFromSearch('?LOINC+60591-5'), 'LOINC 60591-5');
	assert.equal(targetFromSearch(''), '');
});

test('search ranks preferred languages and escapes HTML in snippets', () => {
	const index = [
		{
			u: '/fr-001/',
			l: 'fr-001',
			t: 'Résumé Patient International',
			h: 'Allergies',
			x: 'Résumé <script>alert(1)</script> allergie'
		},
		{
			u: '/en-001/',
			l: 'en-001',
			t: 'International Patient Summary',
			h: 'Allergies',
			x: 'Patient summary allergy list'
		}
	];
	const hits = search(index, 'allergy', 10, ['en']);
	assert.equal(hits.length, 1);
	assert.equal(hits[0].url, '/en-001/');

	const frHits = search(index, 'résumé', 10, ['fr']);
	assert.equal(frHits.length, 1);
	assert.ok(!frHits[0].snippet.includes('<script>'));
	assert.ok(frHits[0].snippet.includes('&lt;script&gt;'));
});

test('serializeJsonLd escapes script-breaking characters', () => {
	const serialized = serializeJsonLd({ text: '</script><img src=x>&' });
	assert.ok(!serialized.includes('</script>'));
	assert.ok(!serialized.includes('<'));
	assert.ok(!serialized.includes('>'));
	assert.ok(!serialized.includes('&'));
	assert.deepEqual(JSON.parse(serialized), { text: '</script><img src=x>&' });
});

test('Schema.org JSON-LD builders emit valid graphs with language-appropriate FAQ', () => {
	const home = homeJsonLd({
		title: 'International Patient Summary',
		summary: 'Summary',
		locales: [{ code: 'en-001' }, { code: 'fr-001' }]
	});
	assert.equal(home['@context'], 'https://schema.org');
	assert.ok(home['@graph'].some((n) => n['@type'] === 'WebSite'));
	assert.ok(home['@graph'].some((n) => n['@type'] === 'FAQPage'));

	const enPage = localeJsonLd({
		locale: 'en-001',
		inLanguage: 'en',
		title: 'International Patient Summary (IPS)',
		summary: 'Summary',
		sections: [{ text: 'Why the IPS exists' }]
	});
	assert.ok(enPage['@graph'].some((n) => n['@type'] === 'TechArticle'));
	assert.ok(enPage['@graph'].some((n) => n['@type'] === 'BreadcrumbList'));
	assert.ok(enPage['@graph'].some((n) => n['@type'] === 'FAQPage'));

	const frPage = localeJsonLd({
		locale: 'fr-001',
		inLanguage: 'fr',
		title: 'Résumé patient international',
		summary: 'Résumé',
		sections: [{ text: 'Pourquoi' }]
	});
	assert.ok(frPage['@graph'].some((n) => n['@type'] === 'TechArticle'));
	assert.ok(!frPage['@graph'].some((n) => n['@type'] === 'FAQPage'));

	const about = aboutJsonLd({ localeCount: 127 });
	assert.ok(about['@graph'].some((n) => n['@type'] === 'AboutPage'));
});

test('built search index is split per locale with a compact manifest', () => {
	const manifestPath = join(BUILD, 'search-index.json');
	assert.ok(existsSync(manifestPath), 'build/search-index.json must exist');
	const manifestSize = statSync(manifestPath).size;
	assert.ok(manifestSize < 20_000, `manifest should be < 20 KB, got ${manifestSize} bytes`);

	const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
	assert.equal(manifest.version, 2);
	assert.equal(manifest.defaultLocale, 'en-001');
	assert.ok(Array.isArray(manifest.locales) && manifest.locales.length >= 100);
	assert.ok(Array.isArray(manifest.canonical) && manifest.canonical.length > 10);

	for (const code of manifest.locales) {
		const localePath = join(BUILD, 'search-index', `${code}.json`);
		assert.ok(existsSync(localePath), `missing per-locale search index: ${localePath}`);
		const entries = JSON.parse(readFileSync(localePath, 'utf8'));
		assert.ok(entries.length >= 1, `${code}.json must contain at least one entry`);
	}

	const enEntries = JSON.parse(readFileSync(join(BUILD, 'search-index', 'en-001.json'), 'utf8'));
	assert.ok(
		enEntries.some((e) => e.u === '/about/'),
		'en-001 search index should include /about/'
	);
});

test('built HTML pages contain valid Schema.org JSON-LD', () => {
	const checks = [
		{ file: 'index.html', types: ['Organization', 'WebSite', 'FAQPage'] },
		{
			file: 'en-001/index.html',
			types: ['Organization', 'BreadcrumbList', 'TechArticle', 'FAQPage']
		},
		{ file: 'fr-001/index.html', types: ['Organization', 'BreadcrumbList', 'TechArticle'] },
		{ file: 'about/index.html', types: ['Organization', 'AboutPage'] }
	];
	for (const { file, types } of checks) {
		const html = readFileSync(join(BUILD, file), 'utf8');
		const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
		assert.ok(match, `${file} must contain JSON-LD script`);
		const data = JSON.parse(match[1]);
		assert.equal(data['@context'], 'https://schema.org');
		const foundTypes = data['@graph'].map((n) => n['@type']);
		for (const expected of types) {
			assert.ok(foundTypes.includes(expected), `${file} JSON-LD missing ${expected}`);
		}
		if (file === 'fr-001/index.html') {
			assert.ok(!foundTypes.includes('FAQPage'), 'fr-001 must not include English FAQPage');
		}
	}
});
