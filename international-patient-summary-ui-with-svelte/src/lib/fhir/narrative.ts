// Sanitise FHIR narrative XHTML before display (spec §7, P2-T8).
//
// FHIR's narrative rules already forbid scripts, forms and event handlers;
// a document can still break them, so the viewer enforces an allowlist.
// Headings inside a narrative are rewritten as paragraphs so the page keeps
// one h1 and sections as h2 (spec §7 accessibility).
import DOMPurify from 'dompurify';
import type { IpsSection } from './types.ts';

const ALLOWED_TAGS = [
	'a',
	'abbr',
	'acronym',
	'b',
	'big',
	'blockquote',
	'br',
	'caption',
	'cite',
	'code',
	'col',
	'colgroup',
	'dd',
	'dfn',
	'div',
	'dl',
	'dt',
	'em',
	'hr',
	'i',
	'img',
	'li',
	'ol',
	'p',
	'pre',
	'q',
	'samp',
	'small',
	'span',
	'strong',
	'sub',
	'sup',
	'table',
	'tbody',
	'td',
	'tfoot',
	'th',
	'thead',
	'tr',
	'tt',
	'ul',
	'var',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6'
];
const ALLOWED_ATTR = [
	'href',
	'name',
	'title',
	'alt',
	'src',
	'colspan',
	'rowspan',
	'scope',
	'lang',
	'dir',
	'id'
];

/** Safe href and src schemes: web links, mail, and in-page fragments; images may only be inline data:. */
const SAFE_URL = /^(?:https?:|mailto:|#)/i;
const SAFE_IMG = /^data:image\/(?:png|gif|jpe?g|webp);/i;

let instance: ReturnType<typeof DOMPurify> | undefined;
function purifier() {
	if (instance) return instance;
	const purify = DOMPurify(window);
	purify.addHook('afterSanitizeAttributes', (node) => {
		const element = node as Element;
		if (element.hasAttribute?.('href')) {
			const href = element.getAttribute('href') ?? '';
			if (!SAFE_URL.test(href.trim())) element.removeAttribute('href');
			else if (!href.startsWith('#')) element.setAttribute('rel', 'noopener noreferrer external');
		}
		if (element.tagName === 'IMG') {
			const src = element.getAttribute('src') ?? '';
			if (!SAFE_IMG.test(src.trim())) element.removeAttribute('src');
		}
		// Ids and names from a document could collide with page ids or clobber document.<name>.
		if (element.hasAttribute?.('id'))
			element.setAttribute('id', `narrative-${element.getAttribute('id')}`);
		if (element.hasAttribute?.('name'))
			element.setAttribute('name', `narrative-${element.getAttribute('name')}`);
	});
	instance = purify;
	return purify;
}

/** Sanitised narrative HTML, safe for {@html}. Empty string when nothing is left. */
export function sanitizeNarrative(div: string | undefined): string {
	if (!div || typeof window === 'undefined') return '';
	const fragment = purifier().sanitize(div, {
		ALLOWED_TAGS,
		ALLOWED_ATTR,
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		RETURN_DOM_FRAGMENT: true
	}) as DocumentFragment;
	// Rewrite intra-narrative fragment links so they keep pointing to prefixed targets.
	const targets = new Set<string>();
	for (const el of Array.from(fragment.querySelectorAll('[id], [name]'))) {
		const id = el.getAttribute('id');
		const name = el.getAttribute('name');
		if (id) targets.add(id);
		if (name) targets.add(name);
	}
	if (targets.size > 0) {
		for (const link of Array.from(fragment.querySelectorAll('a[href^="#"]'))) {
			const raw = (link.getAttribute('href') ?? '').slice(1);
			if (raw && targets.has(`narrative-${raw}`)) {
				link.setAttribute('href', `#narrative-${raw}`);
			}
		}
	}
	for (const heading of Array.from(fragment.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
		const p = heading.ownerDocument.createElement('p');
		p.className = 'narrative-heading';
		const strong = heading.ownerDocument.createElement('strong');
		strong.append(...Array.from(heading.childNodes));
		p.append(strong);
		heading.replaceWith(p);
	}
	const holder = document.createElement('div');
	holder.append(fragment);
	return holder.innerHTML.trim();
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0'
};

const BLOCK_END_TAGS = new Set([
	'p',
	'div',
	'li',
	'tr',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'dt',
	'dd'
]);

function decodeEntity(match: string, hex?: string, dec?: string, named?: string): string {
	if (hex || dec) {
		const code = parseInt(hex ?? dec!, hex ? 16 : 10);
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
	}
	return NAMED_ENTITIES[named!.toLowerCase()] ?? match;
}

/** A superscript that is not an ordinal or a mark: flattened, 10<sup>9</sup> would read as 109. */
const isExponent = (words: string) => !/^\s*(?:st|nd|rd|th|er|re|e|TM|SM|®|©|™)?\s*$/i.test(words);

function stripTagsWithoutDom(xhtml: string): string {
	let out = '';
	let skipUntil: 'script' | 'style' | undefined;
	let i = 0;
	while (i < xhtml.length) {
		const lt = xhtml.indexOf('<', i);
		if (lt === -1) {
			if (!skipUntil) out += xhtml.slice(i);
			break;
		}
		if (!skipUntil) out += xhtml.slice(i, lt);
		const gt = xhtml.indexOf('>', lt + 1);
		if (gt === -1) {
			if (!skipUntil) out += xhtml.slice(lt);
			break;
		}
		const rawTag = xhtml.slice(lt + 1, gt).trim();
		const closing = rawTag.startsWith('/');
		const name = (closing ? rawTag.slice(1) : rawTag).split(/[\s/]/, 1)[0].toLowerCase();
		if (skipUntil) {
			if (closing && name === skipUntil) skipUntil = undefined;
		} else if ((name === 'script' || name === 'style') && !closing && !rawTag.endsWith('/')) {
			skipUntil = name;
		} else if (name === 'br' || (closing && BLOCK_END_TAGS.has(name))) {
			out += '\n';
		} else if (name === 'sup') {
			// Joined to its number, with no space the tag would otherwise leave.
			const end = xhtml.indexOf('</sup', gt + 1);
			if (!closing && isExponent(xhtml.slice(gt + 1, end === -1 ? undefined : end))) out += '^';
		} else {
			out += ' ';
		}
		i = gt + 1;
	}
	return out.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g, decodeEntity);
}

/** Narrative XHTML as plain text, for the Markdown and PDF exports. */
export function narrativeToText(div: string | undefined): string {
	if (!div) return '';
	if (typeof DOMParser !== 'undefined') {
		const doc = new DOMParser().parseFromString(div, 'text/html');
		for (const el of Array.from(doc.querySelectorAll('script, style'))) el.remove();
		for (const br of Array.from(doc.querySelectorAll('br'))) br.replaceWith('\n');
		for (const sup of Array.from(doc.querySelectorAll('sup')))
			if (isExponent(sup.textContent ?? '')) sup.prepend('^');
		for (const block of Array.from(
			doc.querySelectorAll('p, div, li, tr, h1, h2, h3, h4, h5, h6, dt, dd')
		))
			block.append('\n');
		for (const cell of Array.from(doc.querySelectorAll('td, th'))) cell.append(' ');
		return (doc.body.textContent ?? '')
			.split('\n')
			.map((l) => l.replace(/\s+/g, ' ').trim())
			.filter(Boolean)
			.join('\n');
	}
	return stripTagsWithoutDom(div)
		.split('\n')
		.map((l) => l.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
}

/** With no entry references, the text is the section's only account, even beside an emptyReason. */
export function hasNoEntries(section: IpsSection): boolean {
	return section.entries.length + section.absentEntries.length + section.unresolved.length === 0;
}
