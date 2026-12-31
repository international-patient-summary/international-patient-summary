import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { canonicalLocale, htmlAttributes, localeLabel, matchLocale } from '../src/lib/locales.js';
import {
	dedupeByUrl,
	dedupeByUrlAndText,
	preferredSearchLocales,
	search,
	targetFromSearch
} from '../src/lib/search.js';
import { FAQ } from '../src/lib/faq.js';
import { aboutJsonLd, homeJsonLd, localeJsonLd, serializeJsonLd } from '../src/lib/schema.js';

import { registerHooks } from 'node:module';
import { hero } from '../src/lib/hero.js';
import { ui } from '../src/lib/i18n.js';
import { firstParagraph, render, splitTitle } from '../src/lib/markdown.js';

test('content lookup and rendering use the vendored locale sources', async () => {
	// Supply the eager raw glob that Vite provides at build time. Run the real
	// server module under Node so its source appears in the coverage report.
	const target = new URL('../src/lib/server/content.js', import.meta.url).href;
	const hook = registerHooks({
		load(url, context, nextLoad) {
			const loaded = nextLoad(url, context);
			if (url !== target) return loaded;
			const glob = `import {globSync, readFileSync} from 'node:fs';
			import.meta.glob = pattern => Object.fromEntries(globSync(pattern.slice(1)).map(
				path => ['/' + path, readFileSync(path, 'utf8')]
			));`;
			return { ...loaded, source: glob + loaded.source };
		}
	});
	try {
		const { locales, canonicalOf, readPage } = await import(target);
		assert.ok(locales().includes('en-001'));
		assert.equal(canonicalOf('en-001'), 'en-001');
		assert.equal(readPage('missing'), undefined);
		const citations = readPage('en-001').match(/id="ref-\d+"/g);
		assert.ok(citations?.length);
		for (const code of locales()) {
			const page = render(readPage(code));
			assert.ok(page.title && page.html, code);
			// The summary is a meta description: it never ends introducing the list after it.
			// Thai ends a sentence with no punctuation.
			assert.match(
				page.summary,
				code.startsWith('th-') ? /ปลอดภัย$/ : /\p{Sentence_Terminal}$/u,
				code
			);
			const [references, further] = page.headings.slice(-2);
			assert.deepEqual([references.depth, further.depth], [2, 3], code);
			if (!code.startsWith('en-')) {
				assert.notEqual(references.text, 'References', code);
				assert.notEqual(further.text, 'Further reading', code);
			}
			assert.deepEqual(page.html.match(/id="ref-\d+"/g), citations, code);
			if (readPage(code).includes('<a id="references">')) {
				for (const id of ['references', 'further-reading']) {
					assert.equal(page.html.split('id="' + id + '"').length, 2, code);
				}
			}
			assert.ok(hero(code).tagline && ui(code).skipToContent, code);
		}
	} finally {
		hook.deregister();
	}
});

test('Markdown headings, summaries and safe links', () => {
	assert.equal(splitTitle('Body').title, '');
	assert.equal(firstParagraph('# Heading'), '');
	assert.equal(firstParagraph('Summary. Next:'), 'Summary.');
	for (const [paragraph, summary] of [
		['一。二：', '一。'],
		['पहला। दूसरा:', 'पहला।'],
		['پہلا۔ دوسرا:', 'پہلا۔'],
		['មួយ។ ពីរ៖', 'មួយ។'],
		['ประโยคแรก\nประโยคที่สอง:', 'ประโยคแรก'],
		['A wrapped\nsentence. Then:', 'A wrapped sentence.'],
		['Only an introduction:', 'Only an introduction']
	])
		assert.equal(firstParagraph(paragraph), summary, paragraph);
	const page = render(
		'# Title\n\n## Index\n\n## Index\n\n[site](https://example.org "link") [unsafe](javascript:bad)'
	);
	assert.deepEqual(
		page.headings.map((h) => h.id),
		['index', 'index-1']
	);
	assert.match(page.html, /noopener noreferrer/);
	assert.doesNotMatch(page.html, /javascript:/);
	assert.equal(hero('pt-pt').language, 'Idioma');
	assert.equal(hero('zh-tw').language, '語言');
	assert.deepEqual(hero('unknown'), hero('en'));
});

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
	assert.equal(targetFromSearch('?a%3Db'), 'a=b');
	assert.equal(targetFromSearch('?q=allergy&utm_source=x'), 'allergy');
	assert.equal(targetFromSearch('?utm_source=x'), '');
	assert.equal(targetFromSearch('?100%+cover'), '100% cover');
	assert.equal(targetFromSearch('?fbclid=x&utm_medium=y'), '');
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
	assert.deepEqual(search(index, 'resume', 10, ['fr']), frHits);
	assert.match(frHits[0].snippet, /<mark>Résumé<\/mark>/);
	const decomposed = 'Re\u0301sume\u0301';
	const [hit] = search([{ ...index[0], x: '<a> ' + decomposed + ' & IPS' }], 'resume IPS');
	assert.equal(hit.snippet, '&lt;a&gt; <mark>' + decomposed + '</mark> &amp; <mark>IPS</mark> …');
	assert.deepEqual(search([{ ...index[0], x: 'का' }], 'कि'), []);
	const [mixed] = search([{ ...index[0], x: decomposed + ' की' }], 'क');
	assert.ok(mixed.snippet.includes('<mark>क</mark>ी'));
	const [balanced] = search([{ ...index[0], x: '\u0958 e\u0301cole' }], 'ecole');
	assert.ok(balanced.snippet.includes('<mark>e\u0301cole</mark>'));
	const [expanded] = search([{ ...index[0], x: '\u0958 test' }], 'क');
	assert.ok(expanded.snippet.includes('<mark>\u0958</mark> test'));
	assert.equal(frHits.length, 1);
	assert.ok(!frHits[0].snippet.includes('<script>'));
	assert.ok(frHits[0].snippet.includes('&lt;script&gt;'));
});

test('a browser language alias ranks its matching index ahead of English', () => {
	for (const [tag, code] of [
		['fil-PH', 'tl-001'],
		['bho', 'bh-001'],
		['iw', 'he-001'],
		['in', 'id-001'],
		['nn', 'nb-001'],
		['no', 'nb-001']
	]) {
		const manifest = { locales: ['en-001', code] };
		const locales = preferredSearchLocales(manifest, [tag]);
		assert.deepEqual(locales, [code, 'en-001']);
		const pages = locales.map((l) => ({
			l,
			u: l,
			t: l === 'en-001' ? 'IPS IPS' : 'IPS',
			h: '',
			x: 'IPS'
		}));
		assert.equal(search(pages, 'IPS', 50, [tag])[0].locale, code);
	}
});

test('search keeps the preferred script and region ahead of a higher-scoring variant', () => {
	const pages = ['zh-001', 'zh-tw', 'en-001', 'en-gb'].map((l) => ({
		l,
		u: l,
		t: l.endsWith('-001') ? 'IPS IPS' : 'IPS',
		h: '',
		x: 'IPS'
	}));
	assert.equal(search(pages, 'IPS', 50, ['zh-HK'])[0].locale, 'zh-tw');
	assert.equal(search(pages, 'IPS', 50, ['en-GB'])[0].locale, 'en-gb');
});

test('a page is in its route’s language, and English without one', () => {
	assert.deepEqual(htmlAttributes(undefined), { lang: 'en', dir: 'ltr' });
	assert.deepEqual(htmlAttributes('ar-001'), { lang: 'ar', dir: 'rtl' });
	assert.deepEqual(htmlAttributes('en-gb-oxendict'), { lang: 'en-GB', dir: 'ltr' });
	for (const [file, tag] of [
		['about/index.html', '<html lang="en" dir="ltr">'],
		['ar-001/index.html', '<html lang="ar" dir="rtl">']
	])
		assert.ok(readFileSync(join(BUILD, file), 'utf8').includes(tag), file);
});

test('matchLocale finds the page a browser means', () => {
	const codes = ['bh-001', 'en-001', 'he-001', 'id-001', 'tl-001', 'zh-001', 'zh-cn', 'zh-tw'];
	for (const [tag, code] of [
		['zh-HK', 'zh-tw'],
		['zh-Hant', 'zh-tw'],
		['zh-Hant-HK', 'zh-tw'],
		['zh_MO', 'zh-tw'],
		['zh-Hans-HK', 'zh-001'],
		['zh-SG', 'zh-001'],
		['zh-CN', 'zh-cn'],
		['fil-PH', 'tl-001'],
		['bho', 'bh-001'],
		['iw-IL', 'he-001'],
		['in-ID', 'id-001']
	])
		assert.equal(matchLocale([tag], codes), code, tag);
	assert.equal(matchLocale(['xx'], codes), null);
});

test('a locale is labelled in its own language, or by its code', () => {
	assert.equal(localeLabel('cy-001'), 'Cymraeg');
	assert.equal(localeLabel('xx-001'), 'xx-001');
});

test('canonicalLocale names the general page of a text, or the page itself', () => {
	const pages = { 'fr-001': 'a', 'fr-be': 'a', 'fr-ca': 'b', 'en-gb': 'c', 'en-ie': 'c' };
	for (const [code, main] of [
		['fr-001', 'fr-001'],
		['fr-be', 'fr-001'],
		['fr-ca', 'fr-ca'],
		['en-gb', 'en-gb'],
		['en-ie', 'en-gb']
	])
		assert.equal(canonicalLocale(code, pages), main, code);
});

test('built pages that repeat a text name one main page, and the sitemap lists only that', () => {
	const canonicalOf = (code) =>
		readFileSync(join(BUILD, code, 'index.html'), 'utf8').match(
			/<link rel="canonical" href="https:\/\/[^/]+\/([^/]+)\/"/
		)?.[1];
	for (const [code, main] of [
		['fr-fr', 'fr-001'],
		['fr-001', 'fr-001'],
		['en-ie', 'en-gb'],
		['en-us', 'en-us'],
		['pt-br', 'pt-br']
	])
		assert.equal(canonicalOf(code), main, code);
	const sitemap = readFileSync(join(BUILD, 'sitemap.xml'), 'utf8');
	const { locales } = JSON.parse(readFileSync(join(BUILD, 'search-index.json'), 'utf8'));
	for (const code of locales) {
		const main = canonicalOf(code);
		assert.equal(canonicalOf(main), main, `${code} names ${main}, which names another`);
		assert.equal(sitemap.includes(`/${code}/</loc>`), code === main, `${code} in the sitemap`);
	}
});

test('search lists each page once, and each text once', () => {
	const a = { u: '/a/', x: 'one' };
	const b = { u: '/b/', x: 'one' };
	const c = { u: '/c/', x: 'two' };
	assert.deepEqual(
		dedupeByUrl([
			[a, b],
			[a, c]
		]),
		[a, b, c]
	);
	assert.deepEqual(
		dedupeByUrlAndText([
			[a, b],
			[a, c]
		]),
		[a, c]
	);
	assert.deepEqual(search([a], '  '), []);
});

test('serializeJsonLd escapes script-breaking characters', () => {
	const serialized = serializeJsonLd({ text: '</script><img src=x>&' });
	assert.ok(!serialized.includes('</script>'));
	assert.ok(!serialized.includes('<'));
	assert.ok(!serialized.includes('>'));
	assert.ok(!serialized.includes('&'));
	assert.deepEqual(JSON.parse(serialized), { text: '</script><img src=x>&' });
});

test('Schema.org JSON-LD builders emit valid graphs', () => {
	const home = homeJsonLd({
		title: 'International Patient Summary',
		summary: 'Summary',
		locales: [{ code: 'en-001' }, { code: 'fr-001' }]
	});
	assert.equal(home['@context'], 'https://schema.org');
	assert.ok(home['@graph'].some((n) => n['@type'] === 'WebSite'));

	const enPage = localeJsonLd({
		locale: 'en-001',
		inLanguage: 'en',
		title: 'International Patient Summary (IPS)',
		summary: 'Summary',
		sections: [{ text: 'Why the IPS exists' }]
	});
	assert.ok(enPage['@graph'].some((n) => n['@type'] === 'TechArticle'));
	assert.ok(enPage['@graph'].some((n) => n['@type'] === 'BreadcrumbList'));

	const frPage = localeJsonLd({
		locale: 'fr-001',
		inLanguage: 'fr',
		title: 'Résumé patient international',
		summary: 'Résumé',
		sections: [{ text: 'Pourquoi' }]
	});
	assert.ok(frPage['@graph'].some((n) => n['@type'] === 'TechArticle'));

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
		const page = entries.find((entry) => entry.l === code);
		assert.match(page.x, /Benson.*Grieve/, code + ' must include the last reference');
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
		{ file: 'index.html', types: ['Organization', 'WebSite'] },
		{
			file: 'en-001/index.html',
			types: ['Organization', 'BreadcrumbList', 'TechArticle']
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
		// Markup must match what a visitor sees, and only About shows an FAQ.
		assert.equal(foundTypes.includes('FAQPage'), file === 'about/index.html', `${file} FAQ markup`);
	}
});

test('About shows every question and answer its markup names', () => {
	const html = readFileSync(join(BUILD, 'about/index.html'), 'utf8');
	const data = JSON.parse(
		html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]
	);
	const { mainEntity } = data['@graph'].find((n) => n['@type'] === 'FAQPage');
	assert.equal(mainEntity.length, FAQ.length);
	// The markup escapes every `<`, so these tags can only be the page's own.
	for (const { name, acceptedAnswer } of mainEntity) {
		assert.ok(html.includes(`>${name}</h3>`), name);
		assert.ok(html.includes(`>${acceptedAnswer.text}</p>`), acceptedAnswer.text);
	}
});

// Every locale's page and its `lang`, written out: a change to the code cannot change what
// is expected of it. A new locale is added here.
const LANGUAGE_TAGS = `
ar-001=ar ar-dz=ar-DZ ar-eg=ar-EG bg-001=bg bg-bg=bg-BG bh-001=bh bn-001=bn bn-bd=bn-BD
bn-in=bn-IN cs-001=cs cs-cz=cs-CZ cy-001=cy cy-ar=cy-AR cy-gb=cy-GB da-001=da da-dk=da-DK
de-001=de de-at=de-AT de-de=de-DE el-001=el el-cy=el-CY el-gr=el-GR en-001=en en-gb=en-GB
en-gb-oxendict=en-GB en-ie=en-IE en-us=en-US es-001=es es-es=es-ES es-mx=es-MX et-001=et
et-ee=et-EE eu-001=eu eu-es=eu-ES fa-001=fa fi-001=fi fi-fi=fi-FI fr-001=fr fr-be=fr-BE
fr-ca=fr-CA fr-fr=fr-FR fr-lu=fr-LU ga-001=ga ga-ie=ga-IE gd-001=gd gd-gb=gd-GB gu-001=gu
ha-001=ha he-001=he hi-001=hi hi-in=hi-IN hi-np=hi-NP hr-001=hr hr-hr=hr-HR hu-001=hu
hu-hu=hu-HU id-001=id id-id=id-ID id-my=id-MY is-001=is is-is=is-IS it-001=it it-it=it-IT
ja-001=ja ja-jp=ja-JP jv-001=jv km-001=km km-kh=km-KH kn-001=kn ko-001=ko ko-kr=ko-KR
lb-001=lb lb-lu=lb-LU lo-001=lo lo-la=lo-LA lt-001=lt lt-lt=lt-LT lv-001=lv lv-lv=lv-LV
mr-001=mr ms-001=ms mt-001=mt mt-mt=mt-MT nb-001=nb nb-no=nb-NO nl-001=nl nl-be=nl-BE
nl-nl=nl-NL pa-001=pa pcm-001=pcm pl-001=pl pl-pl=pl-PL pt-001=pt pt-br=pt-BR pt-pt=pt-PT
ro-001=ro ro-ro=ro-RO ru-001=ru ru-by=ru-BY ru-ru=ru-RU sco-001=sco sco-gb=sco-GB
sk-001=sk sk-sk=sk-SK sl-001=sl sl-si=sl-SI sv-001=sv sv-se=sv-SE sw-001=sw sw-tz=sw-TZ
ta-001=ta te-001=te th-001=th th-th=th-TH tl-001=tl tr-001=tr tr-tr=tr-TR uk-001=uk
ur-001=ur vi-001=vi vi-vn=vi-VN wuu-001=wuu yue-001=yue zh-001=zh zh-cn=zh-CN zh-th=zh-TH
zh-tw=zh-TW
`;
const RIGHT_TO_LEFT = ['ar-001', 'ar-dz', 'ar-eg', 'fa-001', 'he-001', 'ur-001'];
const localeTags = () =>
	new Map(
		LANGUAGE_TAGS.trim()
			.split(/\s+/)
			.map((pair) => pair.split('='))
	);

/** Each locale as an `hreflang` alternate, and English as the default. */
function expectedAlternates(codes) {
	return [
		...codes.map((code) => `${code.replace(/-001$/, '')} /${code}/`),
		'x-default /en-001/'
	].sort();
}

const alternates = (xml) =>
	[...xml.matchAll(/rel="alternate" hreflang="([^"]+)" href="https:\/\/[^/"]+([^"]+)"/g)]
		.map(([, hreflang, path]) => `${hreflang} ${path}`)
		.sort();

test('every built locale page has its language, its direction and every alternate', () => {
	const tags = localeTags();
	const built = readdirSync(BUILD).filter((name) => existsSync(join(BUILD, name, 'sitemap.xml')));
	assert.deepEqual(built.sort(), [...tags.keys()].sort());
	const expected = expectedAlternates(built);
	for (const [code, lang] of tags) {
		const html = readFileSync(join(BUILD, code, 'index.html'), 'utf8');
		const dir = RIGHT_TO_LEFT.includes(code) ? 'rtl' : 'ltr';
		assert.ok(html.includes(`<html lang="${lang}" dir="${dir}">`), `${code}: ${lang} ${dir}`);
		assert.deepEqual(alternates(html), expected, code);
	}
});

test('the sitemaps list every alternate for each locale page', () => {
	const expected = expectedAlternates([...localeTags().keys()]);
	const localeEntries = (file) =>
		readFileSync(join(BUILD, file), 'utf8')
			.split('<url>')
			.filter((entry) => /<loc>https:\/\/[^/]+\/[a-z]{2,3}(-[a-z0-9]+)+\/<\/loc>/.test(entry));
	const listed = localeEntries('sitemap.xml');
	assert.ok(listed.length > 10);
	for (const entry of listed) assert.deepEqual(alternates(entry), expected, entry.slice(0, 120));
	for (const code of localeTags().keys()) {
		const [entry] = localeEntries(join(code, 'sitemap.xml'));
		assert.deepEqual(alternates(entry ?? ''), expected, code);
	}
});

test('the home page names each language in that language', () => {
	const html = readFileSync(join(BUILD, 'index.html'), 'utf8');
	const links = [...html.matchAll(/<a class="start-link" href="[^"]*?([a-z0-9-]+)\/"([^>]*)>/g)]
		.map(([, code, rest]) => [code, rest.match(/ lang="([^"]+)"/)?.[1]])
		// The first link reads on to the introduction, in the page's own words.
		.slice(1);
	assert.deepEqual(new Map(links), localeTags());
});

test('a language name does not match the lists of languages', () => {
	const entries = JSON.parse(readFileSync(join(BUILD, 'search-index', 'en-001.json'), 'utf8'));
	assert.ok(entries.some((e) => e.u === '/') && entries.some((e) => e.u === '/en-001/'));
	for (const name of ['Cymraeg', 'Kiswahili', 'Українська'])
		assert.deepEqual(search(entries, name), [], name);
});

test('the type check finds a type error in a script and in a component', (t) => {
	const probe = mkdtempSync(join('src', 'type-probe-'));
	t.after(() => rmSync(probe, { recursive: true, force: true }));
	writeFileSync(join(probe, 'probe.js'), "/** @type {number} */\nexport const count = 'one';\n");
	writeFileSync(join(probe, 'Probe.svelte'), "<script>\n\t'text'.noSuchMethod();\n</script>\n");
	const env = { ...process.env };
	delete env.NODE_V8_COVERAGE;
	const run = spawnSync('pnpm', ['run', 'check'], { encoding: 'utf8', env });
	const output = run.stdout + run.stderr;
	assert.notEqual(run.status, 0, output);
	assert.match(output, /probe\.js/);
	assert.match(output, /Probe\.svelte/);
});
