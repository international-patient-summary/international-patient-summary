// JSON or YAML text → a plain object (spec §6.1 F-LOAD-5…7).
//
// FHIR has no official YAML format. YAML here is an alternative spelling of
// FHIR JSON, so a YAML document must parse to exactly the object its JSON
// equivalent would: YAML 1.2 core schema only (no YAML 1.1 coercions such as
// `no` → false), unique keys, a low alias budget, no custom tags, one document.
import { isScalar, parseAllDocuments, visit, type Document } from 'yaml';

export type InputFormat = 'json' | 'yaml';

/** Default maximum input size, in bytes (spec F-LOAD-5). */
export const MAX_INPUT_BYTES = 10 * 1024 * 1024;

/** Aliases a YAML document may expand; real FHIR YAML needs none. */
export const MAX_ALIAS_COUNT = 50;

/**
 * A load or parse failure. `key` is an i18n message key under `load.errors.`;
 * `line` and `column` are 1-based when the parser reported them.
 */
export class LoadError extends Error {
	key: string;
	values: Record<string, string | number>;
	line?: number;
	column?: number;

	constructor(
		key: string,
		values: Record<string, string | number> = {},
		position?: { line?: number; column?: number },
		detail?: string
	) {
		super(detail ?? key);
		this.name = 'LoadError';
		this.key = key;
		this.values = values;
		this.line = position?.line;
		this.column = position?.column;
	}
}

export interface ParseHint {
	filename?: string;
	mimeType?: string;
}

export interface ParseResult {
	data: unknown;
	format: InputFormat;
	/**
	 * JSON text holding each number as the source wrote it (F-EXP-1): the input
	 * itself (BOM stripped) for JSON; for YAML, built only when some number's
	 * digits would otherwise be lost.
	 */
	rawJson?: string;
}

/** The format a filename or MIME type names, or undefined when it names none. */
export function formatFromHint(hint: ParseHint = {}): InputFormat | undefined {
	const name = hint.filename?.toLowerCase() ?? '';
	if (name.endsWith('.json')) return 'json';
	if (name.endsWith('.yaml') || name.endsWith('.yml')) return 'yaml';
	const mime = hint.mimeType?.toLowerCase().split(';')[0].trim() ?? '';
	if (mime === 'application/json' || mime === 'application/fhir+json' || mime.endsWith('+json'))
		return 'json';
	if (
		mime === 'application/yaml' ||
		mime === 'application/x-yaml' ||
		mime === 'text/yaml' ||
		mime === 'text/x-yaml'
	)
		return 'yaml';
	return undefined;
}

/** 1-based line and column of a 0-based character offset in text. */
export function positionAt(text: string, offset: number): { line: number; column: number } {
	let line = 1;
	let column = 1;
	for (let i = 0; i < offset && i < text.length; i++) {
		if (text[i] === '\n') {
			line++;
			column = 1;
		} else column++;
	}
	return { line, column };
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		// V8 writes either "(line 3 column 5)" or "at position 42".
		const lineColumn = /line (\d+) column (\d+)/.exec(message);
		if (lineColumn)
			throw new LoadError(
				'invalidJson',
				{},
				{ line: Number(lineColumn[1]), column: Number(lineColumn[2]) },
				message
			);
		const position = /position (\d+)/.exec(message);
		throw new LoadError(
			'invalidJson',
			{},
			position ? positionAt(text, Number(position[1])) : undefined,
			message
		);
	}
}

/** Count open containers, including an empty one and the root, like the service. */
const MAX_DEPTH = 127;

// In Unicode mode a paired surrogate is one code point outside this range.
const UNPAIRED = /[\uD800-\uDFFF]/u;

/** Check syntactically valid JSON before a duplicate key can hide a bad value.
 * Never re-serialize the numbers, even if a valid decimal exceeds Number's range.
 */
function checkJsonSource(text: string): void {
	if (UNPAIRED.test(text)) throw new LoadError('invalidJson');
	let quoted = false;
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === '"') quoted = !quoted;
		else if (quoted && c === '\\') {
			if (text[++i] !== 'u') continue;
			const unit = parseInt(text.slice(i + 1, i + 5), 16);
			i += 4;
			if (unit >= 0xdc00 && unit <= 0xdfff) throw new LoadError('invalidJson');
			if (unit >= 0xd800 && unit <= 0xdbff) {
				if (!/^\\u[dD][c-fC-F]/.test(text.slice(i + 1, i + 5))) throw new LoadError('invalidJson');
				i += 6;
			}
		} else if (!quoted && (c === '[' || c === '{')) {
			if (++depth > MAX_DEPTH) throw new LoadError('invalidJson');
		} else if (!quoted && (c === ']' || c === '}')) depth--;
	}
}

/** Throw if a parsed YAML value holds something FHIR JSON cannot (∞, NaN). */
export function assertJsonCompatible(value: unknown, path = '', depth = 0): void {
	if (depth >= MAX_DEPTH && value !== null && typeof value === 'object')
		throw new LoadError('invalidYaml');
	if (typeof value === 'string' && UNPAIRED.test(value)) throw new LoadError('invalidYaml');
	if (typeof value === 'number' && !Number.isFinite(value))
		throw new LoadError('yamlNonFinite', { path: path || '/' });
	if (typeof value === 'bigint') throw new LoadError('yamlNonFinite', { path: path || '/' });
	if (value instanceof Date || value instanceof Map || value instanceof Set)
		throw new LoadError('yamlUnsupportedType', { path: path || '/' });
	if (Array.isArray(value))
		value.forEach((v, i) => assertJsonCompatible(v, `${path}/${i}`, depth + 1));
	else if (value && typeof value === 'object')
		for (const [k, v] of Object.entries(value)) {
			if (UNPAIRED.test(k)) throw new LoadError('invalidYaml');
			assertJsonCompatible(v, path + '/' + k, depth + 1);
		}
}

const YAML_DECIMAL = /^([+-])?(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

function normalizeYamlNumber(source: string): string | undefined {
	const parts = YAML_DECIMAL.exec(source);
	if (!parts) return undefined;
	const [, rawSign, rawBody, exp = ''] = parts;
	const sign = rawSign === '-' ? '-' : '';
	let body: string;
	if (rawBody.startsWith('.')) {
		body = `0${rawBody}`;
	} else {
		const dot = rawBody.indexOf('.');
		if (dot === -1) {
			body = rawBody.replace(/^0+(?=\d)/, '');
		} else {
			const intPart = rawBody.slice(0, dot).replace(/^0+(?=\d)/, '');
			const fracPart = rawBody.slice(dot + 1);
			body = fracPart ? `${intPart}.${fracPart}` : intPart;
		}
	}
	return `${sign}${body}${exp}`;
}

/**
 * JSON text for a YAML document with its numbers spelled as written, or
 * undefined when parsing them loses no digit. Changes `doc`.
 */
function rawJsonOf(doc: Document, data: unknown): string | undefined {
	// A marker no document can contain, so no string is ever read as a number.
	const mark = `raw-number:${crypto.randomUUID()}:`;
	let lossy = false;
	visit(doc, {
		Pair(_, pair) {
			if (!isScalar(pair.key) || typeof pair.key.value !== 'string')
				throw new LoadError('invalidYaml');
		},
		Scalar(_, node) {
			if (!isScalar(node) || typeof node.value !== 'number' || !node.source) return;
			// Convert non-decimal integers from the token, before Number can round them.
			const written = /^0(?:x[\da-fA-F]+|o[0-7]+)$/.test(node.source)
				? BigInt(node.source).toString()
				: normalizeYamlNumber(node.source);
			if (written === undefined) return;
			if (written !== String(node.value) || /[eE]/.test(written)) lossy = true;
			node.value = mark + written;
		}
	});
	// Validate after marking JSON numbers. A large exponent can overflow a
	// JavaScript number, whereas YAML .inf and .nan must still be refused.
	const checked = lossy ? doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT }) : data;
	assertJsonCompatible(checked);
	if (!lossy) return undefined;
	const marked = JSON.stringify(checked);
	return marked.replace(new RegExp(`"${mark}([^"]*)"`, 'g'), '$1');
}

function parseYaml(text: string): { data: unknown; rawJson?: string } {
	const docs = parseAllDocuments(text, {
		schema: 'core',
		// Collection-key warnings can quote document text during toJS.
		// Inspect errors and warnings below without logging the source.
		logLevel: 'silent',
		uniqueKeys: true,
		merge: false,
		strict: true,
		prettyErrors: true,
		customTags: [],
		resolveKnownTags: false,
		keepSourceTokens: false
	});
	// parseAllDocuments returns an EmptyStream (an array) when there is nothing.
	const list = Array.isArray(docs) ? docs : [docs];
	if (list.length === 0) throw new LoadError('empty');
	if (list.length > 1) throw new LoadError('yamlMultiDocument', { count: list.length });
	const doc = list[0];
	const problem = doc.errors[0];
	if (problem) {
		const pos = problem.linePos?.[0];
		const key = problem.code === 'DUPLICATE_KEY' ? 'yamlDuplicateKey' : 'invalidYaml';
		throw new LoadError(
			key,
			{},
			pos ? { line: pos.line, column: pos.col } : undefined,
			problem.message
		);
	}
	// A tag the core schema does not define (`!!binary`, `!foo`) is a warning in
	// the yaml library; here it is an error, because FHIR JSON has no tags.
	const tagWarning = doc.warnings.find((w) => w.code === 'TAG_RESOLVE_FAILED');
	if (tagWarning) {
		const pos = tagWarning.linePos?.[0];
		throw new LoadError(
			'yamlCustomTag',
			{},
			pos ? { line: pos.line, column: pos.col } : undefined,
			tagWarning.message
		);
	}
	let data: unknown;
	try {
		data = doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT });
	} catch (error) {
		// The yaml library throws a ReferenceError past the alias limit.
		throw new LoadError(
			'yamlAliasLimit',
			{ max: MAX_ALIAS_COUNT },
			undefined,
			error instanceof Error ? error.message : String(error)
		);
	}
	return { data, rawJson: rawJsonOf(doc, data) };
}

function yamlResult(source: string): ParseResult {
	try {
		const { data, rawJson } = parseYaml(source);
		return { data, format: 'yaml', ...(rawJson && { rawJson }) };
	} catch (error) {
		// The YAML library can exhaust its own call stack before producing a tree.
		if (error instanceof RangeError) throw new LoadError('invalidYaml');
		throw error;
	}
}

/**
 * Parse JSON or YAML text. The filename or MIME type decides the format when
 * it names one; otherwise JSON is tried first, then YAML.
 */
export function parseText(
	text: string,
	hint: ParseHint = {},
	maxBytes = MAX_INPUT_BYTES
): ParseResult {
	const bytes = new TextEncoder().encode(text).length;
	if (bytes > maxBytes) throw new LoadError('tooLarge', { size: bytes, max: maxBytes });
	// A UTF-8 byte order mark is not part of either format.
	const source = text.replace(/^\ufeff/, '');
	if (source.trim() === '') throw new LoadError('empty');

	const hinted = formatFromHint(hint);
	if (hinted === 'yaml') return yamlResult(source);
	const trimmed = source.trimStart();
	if (hinted === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
		let data: unknown;
		try {
			data = parseJson(source);
		} catch (jsonError) {
			if (hinted === 'json') throw jsonError;
			// A JSON syntax error might be a flow-style YAML mapping.
			try {
				return yamlResult(source);
			} catch {
				throw jsonError;
			}
		}
		// A valid JSON spelling outside our input limits cannot retry as YAML.
		checkJsonSource(source);
		return { data, format: 'json', rawJson: source };
	}
	try {
		return yamlResult(source);
	} catch (yamlError) {
		if (yamlError instanceof LoadError && yamlError.key !== 'invalidYaml') throw yamlError;
		throw new LoadError(
			'notJsonOrYaml',
			{},
			yamlError instanceof LoadError
				? { line: yamlError.line, column: yamlError.column }
				: undefined,
			yamlError instanceof Error ? yamlError.message : undefined
		);
	}
}
