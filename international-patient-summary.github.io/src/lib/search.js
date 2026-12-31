// Client-side search over /search-index.json (manifest) and per-locale files
// /search-index/<locale>.json. The search picker sends queries to /?<query>,
// which SearchGate answers from these indexes.

import { DEFAULT_LOCALE, matchLocale } from './locales.js';

/**
 * The initial per-locale search index codes to load for a reader: any saved
 * locale, each browser language matched against the manifest, and the default
 * locale, deduplicated in priority order.
 *
 * @param {any} manifest
 * @param {readonly string[]} [languages]
 * @param {string | null} [savedLocale]
 */
export function preferredSearchLocales(manifest, languages = [], savedLocale = null) {
	const available = Array.isArray(manifest?.locales) ? manifest.locales : [];
	if (!available.length) return [];
	const availableSet = new Set(available);
	const picked = [];
	const add = (code) => {
		if (code && availableSet.has(code) && !picked.includes(code)) picked.push(code);
	};
	if (savedLocale) add(matchLocale([savedLocale], available));
	for (const tag of languages) add(matchLocale([tag], available));
	add(manifest?.defaultLocale ?? DEFAULT_LOCALE);
	if (!picked.length) add(available[0]);
	return picked;
}

/** Deduplicate search index entries by URL. */
export function dedupeByUrl(lists) {
	const seen = new Set();
	const out = [];
	for (const list of lists) {
		for (const entry of list) {
			if (!seen.has(entry.u)) {
				seen.add(entry.u);
				out.push(entry);
			}
		}
	}
	return out;
}

/** Deduplicate search index entries by URL and body text. */
export function dedupeByUrlAndText(lists) {
	const seenUrls = new Set();
	const seenTexts = new Set();
	const out = [];
	for (const list of lists) {
		for (const entry of list) {
			if (seenUrls.has(entry.u) || seenTexts.has(entry.x)) continue;
			seenUrls.add(entry.u);
			seenTexts.add(entry.x);
			out.push(entry);
		}
	}
	return out;
}

/** The search target from a query string, or '' when there is none. */
export function targetFromSearch(search) {
	let s = search.replace(/^\?/, '');
	if (!s) return '';
	const params = new URLSearchParams(s);
	if (params.has('q')) return /** @type {string} */ (params.get('q')).trim();
	// Links arrive with parameters of their own (?utm_source=…): those are not a search.
	if (s.includes('=')) return '';
	try {
		return decodeURIComponent(s.replace(/\+/g, ' ')).trim();
	} catch {
		return s.replace(/\+/g, ' ').trim();
	}
}

const count = (hay, needle) => {
	let n = 0;
	for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) n++;
	return n;
};

export const escapeHtml = (s) =>
	s.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
	);

// Fold Latin accents only. Other scripts rely on their combining marks.
function fold(text) {
	return text
		.toLowerCase()
		.normalize('NFD')
		.replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
		.normalize('NFC');
}

// Map folded positions back to the original text so NFC expansions,
// decomposed accents and surrogate pairs stay intact.
function sourceOffsets(text) {
	const starts = [];
	const ends = [];
	for (const { segment, index } of new Intl.Segmenter().segment(text)) {
		const length = fold(segment).length;
		const end = index + segment.length;
		const oneToOne = length === segment.length && !/[\uD800-\uDFFF]/.test(segment);
		for (let i = 0; i < length; i++) {
			starts.push(oneToOne ? index + i : index);
			ends.push(oneToOne ? index + i + 1 : end);
		}
	}
	return {
		start: (index) => starts[index] ?? text.length,
		end: (index) => (index > 0 ? (ends[index - 1] ?? text.length) : 0)
	};
}

function snippet(text, lower, words) {
	let at = -1;
	for (const w of words) {
		const i = lower.indexOf(w);
		if (i !== -1 && (at === -1 || i < at)) at = i;
	}
	if (at === -1) return escapeHtml(text.slice(0, 160));
	const original = sourceOffsets(text);
	const start = Math.max(0, at - 70);
	const slice = lower.slice(start, at + 130);
	// Match all query words in a single pass on plain text before HTML-escaping,
	// so words like "mark" or "amp" can never corrupt tags or HTML entities.
	const pattern = [...new Set(words)]
		.sort((a, b) => b.length - a.length)
		.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('|');
	const re = new RegExp(pattern, 'gu');
	let out = '';
	let last = original.start(start);
	for (const m of slice.matchAll(re)) {
		const from = Math.max(last, original.start(start + m.index));
		const to = Math.max(from, original.end(start + m.index + m[0].length));
		out += escapeHtml(text.slice(last, from));
		out += '<mark>' + escapeHtml(text.slice(from, to)) + '</mark>';
		last = to;
	}
	out += escapeHtml(text.slice(last, Math.max(last, original.end(start + slice.length))));
	return (start > 0 ? '… ' : '') + out + ' …';
}

/**
 * Every word must match. Pages in the reader's languages come first (the pages
 * without a locale are English), then by title, heading then body hits.
 */
export function search(index, target, limit = 50, languages = ['en']) {
	// Resolve tags against the indexes actually searched, including the fallback
	// search. A language prefix alone loses aliases and regional preferences.
	const locales = [...new Set(index.map((entry) => entry.l ?? DEFAULT_LOCALE))];
	const wanted = preferredSearchLocales({ locales }, languages);
	const rank = (locale) => {
		const at = wanted.indexOf(locale ?? DEFAULT_LOCALE);
		return at === -1 ? wanted.length : at;
	};
	const words = fold(target).split(/\s+/).filter(Boolean);
	if (!words.length) return [];
	const results = [];
	for (const e of index) {
		const t = fold(e.t);
		const h = fold(e.h);
		const x = fold(e.x);
		let score = 0;
		let ok = true;
		for (const w of words) {
			const tc = count(t, w);
			const hc = count(h, w);
			const xc = count(x, w);
			if (!tc && !hc && !xc) {
				ok = false;
				break;
			}
			score += 10 * tc + 4 * hc + xc;
		}
		if (ok)
			results.push({
				url: e.u,
				locale: e.l,
				title: e.t || e.u,
				score,
				snippet: snippet(e.x, x, words)
			});
	}
	results.sort(
		(a, b) => rank(a.locale) - rank(b.locale) || b.score - a.score || a.title.localeCompare(b.title)
	);
	return results.slice(0, limit);
}
