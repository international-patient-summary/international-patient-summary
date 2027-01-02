#!/usr/bin/env node
// Copy the Lily Design System theme stylesheets into static/assets/themes/, so
// the theme picker can fetch them by URL (themesUrl + slug) from the app's own
// origin. Source: the @lilydesignsystem/themes npm dev dependency.
// Runs before `dev` and `build` (package.json predev/prebuild), at the start of
// `check` (the type of `asset()` lists static/ files), and by hand
// with `pnpm run sync:lily`.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(
	dirname(fileURLToPath(import.meta.resolve('@lilydesignsystem/themes/package.json'))),
	'dist'
);
const out = join(root, 'static', 'assets', 'themes');
const files = (await readdir(src)).filter((f) => f.endsWith('.css')).sort();
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
// A `p + p` rule inside :where() makes the browser restyle so much that a large
// document takes twice as long to render, past the budget of spec §7.
// static/assets/style.css spaces the same paragraphs without it.
const slowRule = /\n[ \t]*:where\(\.record-editor-error-summary > p \+ p\) \{[^}]*\}/g;
for (const f of files) {
	const css = await readFile(join(src, f), 'utf8');
	await writeFile(join(out, f), css.replace(slowRule, ''));
}
console.log(`Vendored ${files.length} Lily theme(s) into static/assets/themes/.`);
