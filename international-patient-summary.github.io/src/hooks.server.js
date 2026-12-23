// Prerendered pages must carry the right `lang` and `dir` in their HTML, not
// only after JavaScript runs: search engines, screen readers and right-to-left
// layout all read them first.
import { htmlAttributes } from '#lib/locales.js';

export async function handle({ event, resolve }) {
	const { lang, dir } = htmlAttributes(event.params.locale);
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('<html lang="en">', `<html lang="${lang}" dir="${dir}">`)
	});
}
