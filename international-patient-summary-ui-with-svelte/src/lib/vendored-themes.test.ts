// bin/vendor-lily.mjs: the theme stylesheets the app serves.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('vendored Lily themes', () => {
	it('leave out the sibling rule that makes a large document render twice as slowly', () => {
		execFileSync('node', ['bin/vendor-lily.mjs']);
		const themes = readdirSync('static/assets/themes').filter((f) => f.endsWith('.css'));

		expect(themes).toContain('light.css');
		for (const theme of themes) {
			const css = readFileSync(`static/assets/themes/${theme}`, 'utf8');
			expect(css).not.toContain('.record-editor-error-summary > p + p');
		}
	});
});
