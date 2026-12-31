// Builds a compact build/search-index.json manifest and per-locale files under
// build/search-index/<locale>.json from the generated HTML. The search picker
// sends queries to /?<query>, which SearchGate answers by loading only the
// reader's locale index first (falling back to the remaining canonical locales
// when a query has no local hits).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { DEFAULT_LOCALE } from '../src/lib/locales.js';

const BUILD = process.argv[2] ?? 'build';
const LOCALE = /^[a-z]{2,3}(-[a-z0-9]{2,8})+$/i;

function walk(dir, out = []) {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) walk(p, out);
		else if (e.name.endsWith('.html')) out.push(p);
	}
	return out;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s) =>
	s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g) => {
		if (g[0] === '#') {
			const n = g[1].toLowerCase() === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
			return Number.isFinite(n) ? String.fromCodePoint(n) : m;
		}
		return ENTITIES[g.toLowerCase()] ?? m;
	});
const strip = (html) =>
	decode(
		html
			.replace(/<(script|style|svg|nav|template)\b[\s\S]*?<\/\1>/gi, ' ')
			.replace(/<!--[\s\S]*?-->/g, ' ')
			.replace(/<[^>]+>/g, ' ')
	)
		.replace(/\s+/g, ' ')
		.trim();

function urlFor(file) {
	const rel = file.slice(BUILD.length).split(sep).join('/');
	if (rel.endsWith('/index.html')) return rel.slice(0, -'index.html'.length);
	return rel.slice(0, -'.html'.length);
}

function localeOf(url) {
	const seg = url.split('/').filter(Boolean);
	if (seg[0] && LOCALE.test(seg[0])) return seg[0].toLowerCase();
	return null;
}

const pages = [];
for (const file of walk(BUILD)) {
	const url = urlFor(file);
	if (url === '/404' || url === '/search-index') continue;
	const html = readFileSync(file, 'utf8');
	if (/<meta[^>]+http-equiv=["']refresh/i.test(html)) continue;
	if (/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)) continue;
	const title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '');
	// Lists of languages are marked data-search-skip: a language name would match them all.
	const main = (html.match(/<main\b[\s\S]*?<\/main>/i) ??
		html.match(/<body\b[\s\S]*<\/body>/i) ?? [''])[0].replace(
		/<(section|p)\b[^>]*\sdata-search-skip\b[^>]*>[\s\S]*?<\/\1>/g,
		' '
	);
	const headings = [...main.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi)]
		.map((m) => strip(m[1]))
		.filter(Boolean);
	pages.push({ url, locale: localeOf(url), title, headings, text: strip(main) });
}

const toEntry = (p) => ({
	u: p.url,
	l: p.locale,
	t: p.title,
	h: p.headings.join(' | '),
	x: p.text
});

const localeCodes = [...new Set(pages.map((p) => p.locale).filter(Boolean))].sort();
const sitePages = pages.filter((p) => !p.locale && (p.title || p.text));

const indexDir = join(BUILD, 'search-index');
mkdirSync(indexDir, { recursive: true });

for (const code of localeCodes) {
	const localPages = pages.filter((p) => p.locale === code && (p.title || p.text));
	const combined = code.startsWith('en-') ? [...sitePages, ...localPages] : localPages;
	const entries = combined.map(toEntry).sort((a, b) => (a.u < b.u ? -1 : 1));
	writeFileSync(join(indexDir, `${code}.json`), JSON.stringify(entries));
}

// Every introduction is searchable, in its own language. Regional pages often repeat
// the general one word for word, so canonical holds one copy of each text: the "-001"
// locale where there is one.
const preference = (p) => (p.locale.endsWith('-001') ? 0 : 1);
const seen = new Set();
const canonical = pages
	.filter((p) => p.locale && (p.title || p.text))
	.sort((a, b) => preference(a) - preference(b) || (a.url < b.url ? -1 : 1))
	.filter((p) => !seen.has(p.text) && seen.add(p.text))
	.map((p) => p.locale)
	.sort();

const manifest = {
	version: 2,
	defaultLocale: DEFAULT_LOCALE,
	pathPattern: '/search-index/{locale}.json',
	locales: localeCodes,
	canonical
};

writeFileSync(join(BUILD, 'search-index.json'), JSON.stringify(manifest));
console.log(
	`search index: ${localeCodes.length} locale files (${canonical.length} canonical, ${sitePages.length} site pages)`
);
