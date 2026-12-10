import { describe, expect, it, vi } from 'vitest';
import { narrativeToText, sanitizeNarrative } from './narrative.ts';
import { fixtureDoc } from '../test-helpers.ts';

describe('narrative', () => {
	const doc = fixtureDoc('hostile-narrative.json');
	const html = sanitizeNarrative(doc.sections[0].narrative);

	it('strips scripts, event handlers and javascript: URLs', () => {
		expect(html).not.toMatch(/<script/i);
		expect(html).not.toMatch(/onclick|onerror/i);
		expect(html).not.toMatch(/javascript:/i);
		expect(html).toContain('href="https://example.org"');
		expect(html).toContain('rel="noopener noreferrer external"');
	});

	it('turns narrative headings into paragraphs, keeping one h1 on the page', () => {
		expect(html).not.toMatch(/<h1/i);
		expect(html).toContain('<p class="narrative-heading"><strong>Heading</strong></p>');
	});

	it('converts narrative to plain text', () => {
		expect(narrativeToText(undefined)).toBe('');
		expect(
			narrativeToText(
				'<div><p>One</p><p>Two <b>three</b></p><table><tr><td>a</td><td>b</td></tr></table></div>'
			)
		).toBe('One\nTwo three\na b');
	});

	it('turns narrative into text without a DOM, as in a worker or on the server', () => {
		vi.stubGlobal('DOMParser', undefined);
		try {
			expect(
				narrativeToText(
					'<div><script>alert(1)</script><style>.a{}</style><p>One &amp; two &amp;lt;<br/>three &lt;4&gt; &#65;&#x42; &#0; &bogus;</p><ul><li>a</li><li>b</li></ul>tail<unclosed'
				)
			).toBe('One & two &lt;\nthree <4> AB &#0; &bogus;\na\nb\ntail<unclosed');
			expect(narrativeToText('<p>One</p>tail')).toBe('One\ntail');
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe('narrative links and images', () => {
	it('keeps in-page links without a rel, drops unsafe links and images, prefixes names, and rewrites intra-narrative anchors', () => {
		const out = sanitizeNarrative(
			'<div xmlns="http://www.w3.org/1999/xhtml"><a href="#top">in page</a>' +
				'<a href="#note1">see note</a><p id="note1">Detail</p>' +
				'<a href="javascript:alert(1)">bad</a><a name="x">bare</a>' +
				'<img src="javascript:alert(1)" alt="bad"/><img src="https://tracker.example/p.gif" alt="remote"/>' +
				'<img src="data:image/png;base64,AAAA" alt="ok"/></div>'
		);
		expect(out).toContain('href="#top"');
		expect(out).toContain('href="#narrative-note1"');
		expect(out).toContain('id="narrative-note1"');
		expect(out).not.toMatch(/javascript:/i);
		expect(out).not.toContain('tracker.example');
		expect(out).toContain('name="narrative-x"');
		expect(out).toContain('alt="bad"');
	});
});
