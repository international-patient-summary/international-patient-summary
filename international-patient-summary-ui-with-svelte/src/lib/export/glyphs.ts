// Which characters a font file can draw, read from its character map (the
// `cmap` table, formats 4 and 12), so the PDF can choose a font for each run of
// text and say when no font has a character (spec F-EXP-3).

export type Draws = (codePoint: number) => boolean;

/** The code points the font in `base64` has a glyph for. */
export function drawsOf(base64: string): Draws {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	const view = new DataView(bytes.buffer);
	const u16 = (at: number) => view.getUint16(at);
	const u32 = (at: number) => view.getUint32(at);

	const has = new Set<number>();
	for (let i = 0; i < u16(4); i++) {
		const record = 12 + i * 16;
		if (binary.slice(record, record + 4) !== 'cmap') continue;
		const cmap = u32(record + 8);
		for (let j = 0; j < u16(cmap + 2); j++) {
			const at = cmap + u32(cmap + 4 + j * 8 + 4);
			if (u16(at) === 12) readFormat12(at);
			else if (u16(at) === 4) readFormat4(at);
		}
	}
	return (codePoint) => has.has(codePoint);

	function readFormat12(at: number) {
		for (let g = 0; g < u32(at + 12); g++) {
			const group = at + 16 + g * 12;
			for (let c = u32(group); c <= u32(group + 4); c++) has.add(c);
		}
	}

	function readFormat4(at: number) {
		const size = u16(at + 6); // twice the number of segments
		for (let s = 0; s < size; s += 2) {
			const end = u16(at + 14 + s);
			const start = u16(at + 16 + size + s);
			const delta = u16(at + 16 + size * 2 + s);
			const offsetAt = at + 16 + size * 3 + s;
			const offset = u16(offsetAt);
			for (let c = start; c <= end && c < 0xffff; c++) {
				// Glyph 0 is the empty box: the font lists the character without drawing it.
				const glyph =
					offset === 0 ? (c + delta) & 0xffff : u16(offsetAt + offset + (c - start) * 2);
				if (glyph !== 0) has.add(c);
			}
		}
	}
}

/** Characters that are never drawn: line breaks, joiners, variation selectors. */
const UNSEEN = /[\p{Cc}\p{Default_Ignorable_Code_Point}]/u;

export interface Run {
	text: string;
	/** The index of the font that draws it, or -1 when none can. */
	font: number;
}

/** Split `text` into runs, each drawn by the first of `fonts` that has all of a character's parts. */
export function runsOf(text: string, fonts: Draws[]): Run[] {
	const runs: Run[] = [];
	for (const { segment } of new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(text)) {
		const seen = [...segment].filter((c) => !UNSEEN.test(c)).map((c) => c.codePointAt(0)!);
		const last = runs.at(-1);
		// A space stays with the text before it, so a run never ends for one.
		const font =
			last && last.font >= 0 && segment.trim() === ''
				? last.font
				: fonts.findIndex((draws) => seen.every(draws));
		if (last?.font === font) last.text += segment;
		else runs.push({ text: segment, font });
	}
	return runs;
}
