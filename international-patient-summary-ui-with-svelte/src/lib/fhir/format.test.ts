import { describe, expect, it } from 'vitest';
import {
	ALLERGY_VERIFICATION_SYSTEM,
	displayOf,
	formatAge,
	formatFhirDate,
	formatHumanName,
	formatPeriod,
	formatQuantityNumber,
	formatQuantityValue,
	formatRange,
	formatRatio,
	statusCodeOf,
	summariseDosage
} from './format.ts';
import { translator } from '../test-helpers.ts';

const t = translator('en-US');

describe('formatters', () => {
	it('prefers display, then text, then system|code', () => {
		expect(
			displayOf({
				coding: [{ system: 'http://snomed.info/sct', code: '1', display: 'Asthma' }],
				text: 'x'
			})
		).toBe('Asthma');
		expect(displayOf({ coding: [{ code: '1' }], text: 'Free text' })).toBe('Free text');
		expect(displayOf({ coding: [{ system: 'http://loinc.org', code: '1234-5' }] })).toBe(
			'LOINC|1234-5'
		);
		expect(displayOf(undefined)).toBeUndefined();
	});

	it('keeps the written day, time and offset across midnight', () => {
		expect(formatFhirDate('2026-03-01T23:30:00-05:00', 'en-GB')).toBe('1 Mar 2026, 23:30 -05:00');
		expect(formatFhirDate('2026-03-01T00:30:00+12:00', 'en-GB')).toBe('1 Mar 2026, 00:30 +12:00');
		expect(formatFhirDate('2026-03-01T00:30:00Z', 'en-GB')).toBe('1 Mar 2026, 00:30 UTC');
	});

	it('writes the month as text and keeps partial dates partial', () => {
		expect(formatFhirDate('2017-01-12', 'en-US')).toBe('Jan 12, 2017');
		expect(formatFhirDate('2017-01-12', 'en-GB')).toBe('12 Jan 2017');
		expect(formatFhirDate('2017-01', 'en-GB')).toBe('Jan 2017');
		expect(formatFhirDate('2017', 'en-GB')).toBe('2017');
		expect(formatFhirDate('not a date', 'en-GB')).toBe('not a date');
	});

	it.each([
		'2025-02-30',
		'1900-02-29',
		'2024-04-31',
		'2025-00',
		'2025-13',
		'2025-01-00',
		'0000-01-01',
		'3/4/2025',
		'2025-02-30T23:30:00-05:00'
	])('keeps the supplied text for invalid calendar date %s', (value) => {
		expect(formatFhirDate(value, 'en-GB')).toBe(value);
		expect(formatAge(value, t, new Date('2026-01-01T00:00:00Z'))).toBeUndefined();
	});

	it('accepts leap days and keeps early years in their own century', () => {
		expect(formatFhirDate('2000-02-29', 'en-GB')).toBe('29 Feb 2000');
		expect(formatFhirDate('0096-02-29', 'en-GB')).toBe('29 Feb 96');
		expect(formatAge('2000-02-29', t, new Date('2024-02-29T12:00:00Z'))).toBe('24 years');
	});

	it('writes quantities the ISMP way and keeps the comparator', () => {
		expect(formatQuantityValue({ value: 5, unit: 'mg' }, 'en-US')).toBe('5 mg');
		expect(formatQuantityValue({ value: 0.5, unit: 'mg' }, 'en-US')).toBe('0.5 mg');
		expect(formatQuantityValue({ value: 5, unit: 'mmol/L', comparator: '<' }, 'en-US')).toBe(
			'<5 mmol/L'
		);
		expect(
			formatRange(
				{ low: { value: 3.5, unit: 'mmol/L' }, high: { value: 5.3, unit: 'mmol/L' } },
				'en-US',
				t
			)
		).toBe('3.5 mmol/L to 5.3 mmol/L');
	});

	it('picks the official name', () => {
		expect(
			formatHumanName([
				{ use: 'nickname', given: ['Bob'] },
				{ use: 'official', given: ['Robert', 'J'], family: 'Smith' }
			])
		).toBe('Robert J Smith');
		expect(formatHumanName([{ text: 'Dr Ann Lee' }])).toBe('Dr Ann Lee');
	});

	it('uses the first readable official name, even after a title-only official name', () => {
		expect(
			formatHumanName([
				{ use: 'usual', text: 'Usual name' },
				{ use: 'official', text: ' ', prefix: ['Dr'], suffix: ['PhD'] },
				{ use: 'official', given: ['  明  ', ' '], family: ' 林 ' },
				{ use: 'official', text: 'Later official name' }
			])
		).toBe('明 林');
	});

	it('prefers usable current names to historical names and falls back in source order', () => {
		const historical = { use: 'maiden', text: '  Previous  name  ' } as const;
		expect(
			formatHumanName([
				historical,
				{ use: 'official' },
				{ family: 'Current' },
				{ use: 'usual', given: ['Usual'] }
			])
		).toBe('Usual');
		expect(
			formatHumanName([
				historical,
				{ use: 'usual', given: [' '] },
				{ prefix: ['Dr'], family: 'Current', suffix: ['III'] }
			])
		).toBe('Dr Current III');
		expect(
			formatHumanName([{ use: 'old', prefix: ['Dr'] }, historical, { use: 'old', family: 'Later' }])
		).toBe('Previous  name');
		expect(formatHumanName([{ prefix: ['Dr'], suffix: ['III'] }])).toBeUndefined();
	});

	it('gives an age in words, never for a partial birth date, and never invents hours for newborns', () => {
		expect(formatAge('1980-03-15', t, new Date('2026-11-15T00:00:00Z'))).toBe('46 years');
		expect(formatAge('2026-10-01', t, new Date('2026-11-15T00:00:00Z'))).toMatch(/weeks?/);
		expect(formatAge('2026-11-15', t, new Date('2026-11-15T14:30:00Z'))).toBe('0 days');
		expect(formatAge('2026-11-14', t, new Date('2026-11-15T14:30:00Z'))).toBe('1 day');
		expect(formatAge('1980', t)).toBeUndefined();
	});

	it('summarises a dosage from text or structure', () => {
		expect(summariseDosage([{ text: '1 tablet daily' }], 'en-US', t).text).toBe('1 tablet daily');
		const s = summariseDosage(
			[
				{
					route: { text: 'oral' },
					timing: { repeat: { frequency: 2, period: 1, periodUnit: 'd' } },
					doseAndRate: [{ doseQuantity: { value: 500, unit: 'mg' } }]
				}
			],
			'en-US',
			t
		);
		expect(s).toEqual({
			text: undefined,
			route: 'oral',
			frequency: '2 times every 1 day',
			dose: '500 mg'
		});
	});

	it('handles open periods, one-sided ranges, partial ratios and as-needed doses', () => {
		expect(displayOf({})).toBeUndefined();
		expect(formatPeriod({}, 'en-US', t)).toBeUndefined();
		expect(formatPeriod({ start: '2026-01-01' }, 'en-US', t)).toBe('From Jan 1, 2026');
		expect(formatPeriod({ end: '2026-12-31' }, 'en-US', t)).toBe('Until Dec 31, 2026');
		expect(formatQuantityNumber({ unit: 'mg' }, 'en-US')).toBeUndefined();
		expect(formatRange({ low: { value: 3, unit: 'mg' } }, 'en-US', t)).toBe('At least 3 mg');
		expect(formatRange({ high: { value: 5, unit: 'mg' } }, 'en-US', t)).toBe('At most 5 mg');
		expect(formatRange({}, 'en-US', t)).toBeUndefined();
		expect(formatRatio(undefined, 'en-US')).toBeUndefined();
		expect(formatRatio({ numerator: { value: 1 }, denominator: { value: 2 } }, 'en-US')).toBe(
			'1 / 2'
		);
		expect(formatRatio({ numerator: { value: 1 } }, 'en-US')).toBe('1');
		expect(formatRatio({ denominator: { value: 2 } }, 'en-US')).toBe('2');
		expect(
			summariseDosage(
				[
					{
						asNeededBoolean: true,
						doseAndRate: [{ doseRange: { low: { value: 1, unit: 'tablet' } } }]
					}
				],
				'en-US',
				t
			)
		).toMatchObject({ frequency: 'as needed', dose: 'At least 1 tablet' });
	});

	it('falls back to the raw value for a locale the platform cannot format', () => {
		expect(formatFhirDate('2020-03-04T10:00:00Z', 'not a locale!')).toBe('2020-03-04T10:00:00Z');
	});

	it('never guesses an age from a date that is not a date', () => {
		expect(formatAge('9999-99-99', t)).toBeUndefined();
	});

	it('selects status codes from the standard system or a bare coding only', () => {
		expect(
			statusCodeOf(
				{
					coding: [
						{ system: 'http://example.org/local', code: 'R' },
						{ system: ALLERGY_VERIFICATION_SYSTEM, code: 'refuted' }
					]
				},
				ALLERGY_VERIFICATION_SYSTEM
			)
		).toBe('refuted');
		expect(statusCodeOf({ coding: [{ code: 'confirmed' }] }, ALLERGY_VERIFICATION_SYSTEM)).toBe(
			'confirmed'
		);
		expect(
			statusCodeOf(
				{ coding: [{ system: 'http://example.org/local', code: 'refuted' }] },
				ALLERGY_VERIFICATION_SYSTEM
			)
		).toBeUndefined();
		expect(statusCodeOf(undefined, ALLERGY_VERIFICATION_SYSTEM)).toBeUndefined();
	});
});
