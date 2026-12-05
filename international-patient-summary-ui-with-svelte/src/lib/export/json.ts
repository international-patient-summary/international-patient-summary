// JSON export (spec F-EXP-1): the Bundle exactly as loaded, 2-space indent,
// preserving exact FHIR decimal lexemes when the original JSON text is available.
import type { Bundle } from 'fhir/r4';

/**
 * Pretty-print validated RFC 8259 JSON with 2-space indentation without parsing
 * numeric tokens through IEEE-754 floats, so trailing zeros (1.2300) and high-precision
 * decimals (0.12345678901234567890) survive export verbatim.
 */
export function formatRawJson(raw: string): string {
	const out: string[] = [];
	const len = raw.length;
	let i = 0;
	let depth = 0;

	const skipWs = () => {
		while (i < len) {
			const c = raw.charCodeAt(i);
			if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) i++;
			else break;
		}
	};

	while (i < len) {
		skipWs();
		if (i >= len) break;
		const ch = raw[i];
		if (ch === '"') {
			const start = i++;
			while (i < len) {
				const c = raw[i++];
				if (c === '\\') i++;
				else if (c === '"') break;
			}
			out.push(raw.slice(start, i));
		} else if (ch === '{' || ch === '[') {
			const close = ch === '{' ? '}' : ']';
			i++;
			skipWs();
			if (i < len && raw[i] === close) {
				i++;
				out.push(ch + close);
			} else {
				depth++;
				out.push(ch, '\n', '  '.repeat(depth));
			}
		} else if (ch === '}' || ch === ']') {
			depth = Math.max(0, depth - 1);
			i++;
			out.push('\n', '  '.repeat(depth), ch);
		} else if (ch === ':') {
			i++;
			out.push(': ');
		} else if (ch === ',') {
			i++;
			out.push(',\n', '  '.repeat(depth));
		} else {
			const start = i;
			while (i < len) {
				const c = raw[i];
				if (
					c === ' ' ||
					c === '\t' ||
					c === '\n' ||
					c === '\r' ||
					c === ',' ||
					c === '}' ||
					c === ']' ||
					c === ':'
				)
					break;
				i++;
			}
			out.push(raw.slice(start, i));
		}
	}
	return `${out.join('')}\n`;
}

/** The same JSON without the white space between tokens, numbers untouched. */
export function compactRawJson(raw: string): string {
	return raw.replace(
		/("[^"\\]*(?:\\.[^"\\]*)*")|\s+/g,
		(_, text: string | undefined) => text ?? ''
	);
}

export function exportJson(bundle: Bundle, rawJson?: string): string {
	if (rawJson) return formatRawJson(rawJson);
	return `${JSON.stringify(bundle, null, 2)}\n`;
}

export function jsonBlob(bundle: Bundle, rawJson?: string): Blob {
	return new Blob([exportJson(bundle, rawJson)], { type: 'application/fhir+json' });
}
