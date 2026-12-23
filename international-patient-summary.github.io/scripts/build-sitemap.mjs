// Builds build/sitemap.xml listing every prerendered page, so it always
// matches what the site publishes. Run after `vite build`.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { SITE_URL } from '../src/lib/site.js';

const BUILD = process.argv[2] ?? 'build';
const EXCLUDE = new Set(['/404.html']);

function walk(dir, out = []) {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) {
			if (e.name !== '_app' && e.name !== 'assets') walk(p, out);
		} else if (e.name.endsWith('.html')) out.push(p);
	}
	return out;
}

const xml = (s) =>
	s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');

const hreflangOf = (code) => (code.endsWith('-001') ? code.slice(0, -4) : code);

const urls = walk(BUILD)
	.map(
		(f) =>
			'/' +
			f
				.slice(BUILD.length + 1)
				.split(sep)
				.join('/')
	)
	.filter((rel) => !EXCLUDE.has(rel))
	.map((rel) => (rel.endsWith('index.html') ? rel.slice(0, -'index.html'.length) : rel))
	.map((rel) => SITE_URL + encodeURI(rel))
	.sort();

// Per-locale pages share one set of hreflang alternates (with x-default -> en-001).
const byLocale = new Map();
const localeRootUrls = [];
for (const u of urls) {
	const m = u.slice(SITE_URL.length).match(/^\/([a-z]{2,3}(?:-[a-z0-9]+)+)\/(.*)$/);
	if (m) {
		byLocale.set(m[1], [...(byLocale.get(m[1]) ?? []), u]);
		if (m[2] === '') localeRootUrls.push([m[1], u]);
	}
}
const alternatesXml =
	localeRootUrls.length > 1
		? [
				...localeRootUrls.map(
					([code, href]) =>
						`\t\t<xhtml:link rel="alternate" hreflang="${xml(hreflangOf(code))}" href="${xml(href)}" />`
				),
				...(byLocale.has('en-001')
					? [
							`\t\t<xhtml:link rel="alternate" hreflang="x-default" href="${xml(`${SITE_URL}/en-001/`)}" />`
						]
					: [])
			].join('\n')
		: '';

const localeRootSet = new Set(localeRootUrls.map(([, href]) => href));
const urlEntry = (u) =>
	alternatesXml && localeRootSet.has(u)
		? `\t<url>\n\t\t<loc>${xml(u)}</loc>\n${alternatesXml}\n\t</url>`
		: `\t<url><loc>${xml(u)}</loc></url>`;

const URLSET_OPEN =
	'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">';
// The main sitemap leaves out a page that names another as its canonical (the same
// text under another locale); it stays among the alternates and in its own sitemap.
const isCanonical = (u) => {
	const rel = decodeURI(u.slice(SITE_URL.length));
	const html = readFileSync(join(BUILD, rel.endsWith('/') ? `${rel}index.html` : rel), 'utf8');
	const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
	return !canonical || canonical === u;
};
const canonicalUrls = urls.filter(isCanonical);
const body = canonicalUrls.map(urlEntry).join('\n');
writeFileSync(
	join(BUILD, 'sitemap.xml'),
	`<?xml version="1.0" encoding="UTF-8"?>\n${URLSET_OPEN}\n${body}\n</urlset>\n`
);
console.log(
	`sitemap: ${canonicalUrls.length} urls (${urls.length - canonicalUrls.length} copies left out)`
);

// Per-locale sitemaps: build/<locale>/sitemap.xml lists that locale's routes.
for (const [locale, list] of byLocale) {
	const lbody = list.map(urlEntry).join('\n');
	writeFileSync(
		join(BUILD, locale, 'sitemap.xml'),
		`<?xml version="1.0" encoding="UTF-8"?>\n${URLSET_OPEN}\n${lbody}\n</urlset>\n`
	);
}
console.log(`sitemap: ${byLocale.size} locale sitemaps`);
