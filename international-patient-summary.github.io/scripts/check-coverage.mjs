// Node's percentage alone ignores modules never loaded by the test process.
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const report = readFileSync('site.lcov', 'utf8');
const measured = new Set([...report.matchAll(/^SF:(.+)$/gm)].map(([, path]) => resolve(path)));
const expected = globSync('src/lib/**/*.js');
const missing = expected.filter((file) => !measured.has(resolve(file)));
if (!expected.length || missing.length) {
	throw new Error('Missing website coverage for ' + (missing.join(', ') || 'src/lib'));
}
console.log('Coverage includes all ' + expected.length + ' website library modules.');
