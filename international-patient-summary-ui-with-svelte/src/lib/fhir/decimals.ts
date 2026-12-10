// A number's written digits (spec F-VIEW-8, F-EXP-1). JavaScript reads 4.00 as
// 4, so where reading a number would lose a digit, the source's spelling is
// kept beside the parsed object, which stays as it was.

/** The written spellings, by the object or array that holds each number. */
const written = new WeakMap<object, Map<string, string>>();

const STRING_OR_NUMBER = /("[^"\\]*(?:\\.[^"\\]*)*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

const isHolder = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** Record, for `data` parsed from `rawJson`, each number a re-spelling would change. */
export function recordDecimals(data: unknown, rawJson: string): void {
	let lossy = false;
	// The same JSON with every number quoted, so it parses to its spelling.
	const quoted = rawJson.replace(
		STRING_OR_NUMBER,
		(_, text: string | undefined, number: string) => {
			if (text) return text;
			if (String(Number(number)) !== number || /[eE]/.test(number)) lossy = true;
			return `"${number}"`;
		}
	);
	if (!lossy) return;
	const pending: [unknown, unknown][] = [[data, JSON.parse(quoted)]];
	while (pending.length > 0) {
		const [value, mirror] = pending.pop()!;
		if (!isHolder(value) || !isHolder(mirror)) continue;
		for (const [key, child] of Object.entries(value)) {
			const spelled = mirror[key];
			if (typeof child !== 'number') pending.push([child, spelled]);
			else if (typeof spelled === 'string' && (spelled !== String(child) || /[eE]/.test(spelled))) {
				let keys = written.get(value);
				if (!keys) written.set(value, (keys = new Map()));
				keys.set(key, spelled);
			}
		}
	}
}

/** How `holder[key]` was written, when that says more than the number does. */
export function writtenNumber(holder: object, key = 'value'): string | undefined {
	const spelled = written.get(holder)?.get(key);
	const value = (holder as Record<string, unknown>)[key];
	return spelled !== undefined && Number(spelled) === value ? spelled : undefined;
}

/**
 * A written number in the locale's grouping, decimal sign and digits, with every
 * digit it has. A number written with an exponent is shown as written.
 */
export function formatWritten(spelled: string, locale: string): string {
	const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(spelled);
	if (!parts) return spelled;
	const [, minus, whole, fraction] = parts;
	const plain = new Intl.NumberFormat(locale, { useGrouping: false });
	const digit = (d: string) => plain.format(Number(d));
	const sign = (value: number, type: Intl.NumberFormatPartTypes) =>
		new Intl.NumberFormat(locale).formatToParts(value).find((p) => p.type === type)?.value;
	const integer = new Intl.NumberFormat(locale, { useGrouping: true }).format(BigInt(whole));
	return [
		minus ? (sign(-1, 'minusSign') ?? '-') : '',
		integer,
		fraction === undefined ? '' : (sign(1.5, 'decimal') ?? '.') + [...fraction].map(digit).join('')
	].join('');
}

/** `JSON.stringify`, with each recorded number spelled as it was written. */
export function stringifyWritten(value: unknown, indent?: number): string {
	// A marker no document can contain, so no string is ever read as a number.
	const mark = `written:${crypto.randomUUID()}:`;
	const marked = JSON.stringify(
		value,
		function (this: object, key: string, child: unknown) {
			const spelled = typeof child === 'number' ? writtenNumber(this, key) : undefined;
			return spelled === undefined ? child : mark + spelled;
		},
		indent
	);
	return marked.replace(new RegExp(`"${mark}([^"]*)"`, 'g'), '$1');
}
