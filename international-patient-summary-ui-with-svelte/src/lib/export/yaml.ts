// YAML export (spec F-EXP-1, tasks.md P6-T3). YAML 1.2 core schema, key
// order kept, and any string YAML would read as another type is quoted — the
// yaml library does this for the core schema, and the round-trip tests
// confirm it. When the original JSON text is available, numeric lexemes are
// emitted verbatim so trailing zeros and >17-digit FHIR decimals are preserved.
// The file starts with a comment: YAML is not an official FHIR format.
import { stringify, type ScalarTag } from 'yaml';

class RawDecimal {
	constructor(readonly raw: string) {}
}

export const rawDecimalTag: ScalarTag = {
	identify: (value: unknown) => value instanceof RawDecimal,
	default: true,
	tag: '!raw-decimal',
	resolve: (str: string) => Number(str),
	stringify: (item) => (item.value as RawDecimal).raw
};

function parseWithRawDecimals(rawJson: string): unknown {
	return JSON.parse(rawJson, function (
		this: unknown,
		_key: string,
		value: unknown,
		context?: { source?: string }
	) {
		if (typeof value === 'number' && typeof context?.source === 'string') {
			return new RawDecimal(context.source);
		}
		return value;
	} as (key: string, value: unknown) => unknown);
}

export const YAML_OPTIONS = {
	schema: 'core',
	lineWidth: 0,
	minContentWidth: 0,
	aliasDuplicateObjects: false,
	defaultStringType: 'PLAIN',
	defaultKeyType: 'PLAIN',
	indent: 2
} as const;

export function exportYaml(data: unknown, comment: string, rawJson?: string): string {
	const header = comment
		.split('\n')
		.map((line) => `# ${line}`.trimEnd())
		.join('\n');
	if (rawJson) {
		const preserved = parseWithRawDecimals(rawJson);
		return `${header}\n${stringify(preserved, { ...YAML_OPTIONS, customTags: [rawDecimalTag] })}`;
	}
	return `${header}\n${stringify(data, YAML_OPTIONS)}`;
}

export function yamlBlob(data: unknown, comment: string, rawJson?: string): Blob {
	return new Blob([exportYaml(data, comment, rawJson)], { type: 'application/yaml' });
}
