// One-page PDF summary (spec F-EXP-3, tasks.md P6-T5…T7), made with pdfmake,
// which is imported only when a PDF is asked for.
//
// Fitting to one page: lay out, read the page count from pdfmake's footer
// callback, and repeat — first shrinking the font to an 8 pt floor, then
// trimming the lowest-priority sections to their most recent items ("+N more
// not shown"), then replacing whole low-priority sections with a notice.
// Every trimmed or omitted section is named on a "Not shown on this page"
// line. Must-show content — identity, alerts, allergies and intolerances,
// active medications — is never trimmed: if it cannot fit on one page at
// 8 pt, the PDF runs to a second page, says "CONTINUED" on both, and the
// caller is told so it can warn before download.
import { pdfPriority } from '../fhir/sections.ts';
import {
	dangerContent,
	holdsRefusal,
	scopedAbsentModels,
	sectionHeading,
	sectionModels,
	stateLabel,
	type EntryModel,
	type ReportModel
} from '../fhir/models.ts';
import { identifierText } from '../fhir/format.ts';
import { hasNoEntries, narrativeToText } from '../fhir/narrative.ts';
import { documentSummary, patientSummary, primaryIdentifier } from '../fhir/summary.ts';
import { drawsOf, runsOf, type Draws } from './glyphs.ts';
import type { FormatContext, IpsDocument, IpsSection, SectionKey } from '../fhir/types.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Content = any;
type DocDefinition = Record<string, any>;

export type PaperSize = 'auto' | 'A4' | 'LETTER';

export interface PdfOptions {
	paper?: PaperSize;
	/** The PDF metadata title: the non-identifying filename (F-EXP-5). */
	title: string;
	now?: Date;
}

/** What the PDF layer needs from the outside world: pdfmake and font bytes. */
export interface PdfDeps {
	pdfMake: {
		createPdf: (def: DocDefinition) => {
			getStream(): Promise<any>;
			getBuffer(): Promise<Uint8Array>;
		};
		addVirtualFileSystem: (vfs: Record<string, string>) => void;
		fonts: Record<string, Record<string, string>>;
	};
	/** Base64 of a font file in static/fonts/, e.g. "NotoSans-Regular.ttf". */
	loadFont: (file: string) => Promise<string>;
}

export interface PdfResult {
	bytes: Uint8Array;
	pageCount: number;
	/** True when must-show content needed a second page. */
	overflow: boolean;
	/** Section keys trimmed or omitted to fit, in the order they were cut. */
	notShown: SectionKey[];
	fontSize: number;
	/** True when some text is drawn with Noto Sans SC. */
	cjk: boolean;
	/** True when no font could draw some character, so it prints as an empty box. */
	missingCharacters: boolean;
}

export const FONT_SIZES = [10, 9.5, 9, 8.5, 8];
const MUST_SHOW: SectionKey[] = ['alerts', 'allergies'];

export function paperFor(locale: string, paper: PaperSize = 'auto'): 'A4' | 'LETTER' {
	if (paper !== 'auto') return paper;
	return /^en-US$/i.test(locale) ? 'LETTER' : 'A4';
}

interface Plan {
	fontSize: number;
	/** Per section: a cap on items shown, or 'omit' for the whole section. */
	caps: Map<IpsSection, number | 'omit'>;
}

interface PreparedSection {
	section: IpsSection;
	title: string;
	/** Its name on the "Not shown on this page" line. */
	shortTitle?: string;
	models: EntryModel[];
	narrative?: string;
	/** Items that are never trimmed (current medicines, and orders not to give or do). */
	mustShow: EntryModel[];
	/** Items that may be trimmed, most recent first. */
	others: EntryModel[];
}

function dateOf(m: EntryModel): string {
	const any = m as unknown as Record<string, string | undefined>;
	return (
		any.effective ?? any.occurrence ?? any.performed ?? any.onset ?? any.timing ?? any.date ?? ''
	);
}

/** Fields that change what the entry means, printed in bold. */
const WARNINGS = ['instruction', 'notice', 'reportStatus'];

function itemLine(m: EntryModel, base: number): Content {
	const fields = m.fields.slice(1).filter((f) => f.value);
	const words = fields.map((f) =>
		['reactionSubstance', 'onset', 'abatement'].includes(f.key) ? f.label + ': ' + f.value : f.value
	);
	const rest: Content = fields.some((f) => WARNINGS.includes(f.key))
		? [
				'  ',
				...fields.flatMap((f, i) => [
					...(i ? [' · '] : []),
					WARNINGS.includes(f.key) ? { text: words[i], bold: true } : words[i]
				])
			]
		: [words.length ? `  ${words.join(' · ')}` : ''];
	// One item never splits across a page break.
	return {
		stack: [{ text: [{ text: m.title, bold: true }, ...rest] }],
		unbreakable: true,
		margin: [0, 0, 0, base * 0.15]
	};
}

/** A report's own date, or else the latest of its results. */
function groupDate([head, ...results]: EntryModel[]): string {
	return dateOf(head) || (results.map(dateOf).sort().at(-1) ?? '');
}

/** The results of a withdrawn report say so too: they are printed as lines of their own. */
function resultsOf(report: ReportModel, { t }: FormatContext): EntryModel[] {
	const status = (report.resource as { status?: string }).status;
	if (status !== 'entered-in-error' && status !== 'cancelled') return report.results;
	const mark = {
		key: 'reportStatus',
		label: t('fields.report'),
		value: `${t('fields.report')}: ${report.statusLabel}`
	};
	return report.results.map((r) => ({
		...r,
		fields: [r.fields[0], mark, ...r.fields.slice(1)]
	}));
}

function prepare(doc: IpsDocument, ctx: FormatContext): PreparedSection[] {
	return doc.sections
		.filter((s) => s.key !== 'alerts' && s.key !== 'allergies')
		.map((section) => {
			const models = section.state === 'known' ? sectionModels(section, doc, ctx) : [];
			// A report and its results stay together, however they are dated or trimmed.
			const groups = models.map((m): EntryModel[] =>
				m.kind === 'report' ? [m, ...resultsOf(m, ctx)] : [m]
			);
			const mustShow: EntryModel[] = [];
			const trimmable: EntryModel[][] = [];
			for (const group of groups) {
				const [head] = group;
				if ((head.kind === 'medication' && head.current) || holdsRefusal(head))
					mustShow.push(...group);
				else trimmable.push(group);
			}
			trimmable.sort((a, b) => groupDate(b).localeCompare(groupDate(a)));
			const others = trimmable.flat();
			return {
				section,
				title: sectionHeading(section, ctx.t),
				// A section the registry does not know has only its author's title to go by.
				shortTitle:
					section.key === 'generic'
						? sectionHeading(section, ctx.t)
						: ctx.t(`sections.${section.key}.title`),
				models: groups.flat(),
				narrative: hasNoEntries(section) ? narrativeToText(section.narrative) : undefined,
				mustShow,
				others
			};
		})
		.sort((a, b) => pdfPriority(a.section.key) - pdfPriority(b.section.key));
}

const scopedLine = (m: EntryModel) =>
	[m.title, ...[m.notToBeDone, m.notice, m.sourceLabel].filter(Boolean).map((s) => `(${s})`)].join(
		' '
	);

/** The pdfmake document for one plan. `pageCount` is filled in during layout. */
function definition(
	doc: IpsDocument,
	ctx: FormatContext,
	prepared: PreparedSection[],
	plan: Plan,
	options: PdfOptions,
	measured: { pageCount: number; continued: boolean }
): DocDefinition {
	const { t, locale } = ctx;
	const base = plan.fontSize;
	const now = options.now ?? new Date();
	const patient = patientSummary(doc, ctx, now);
	const meta = documentSummary(doc, ctx);
	const notStated = t('patient.notStated');
	const identifier = primaryIdentifier(doc, t, now);

	const identity: Content = {
		table: {
			widths: ['*'],
			body: [
				[
					{
						stack: [
							{ text: patient.name ?? notStated, bold: true, fontSize: base + 5 },
							{
								text: [
									{ text: `${t('patient.birthDate')}: `, bold: true },
									patient.birthDateLabel
										? `${patient.birthDateLabel}${patient.ageLabel ? ` (${patient.ageLabel})` : ''}`
										: notStated,
									'    ',
									{ text: `${t('patient.gender')}: `, bold: true },
									patient.genderLabel ?? notStated,
									'    ',
									{ text: `${t('patient.identifiers')}: `, bold: true },
									identifier ? identifierText(identifier) : notStated
								]
							},
							...(meta.statusLabel
								? [{ text: t('document.status') + ': ' + meta.statusLabel, bold: true }]
								: []),
							...(patient.deceasedLabel ? [{ text: patient.deceasedLabel, bold: true }] : []),
							...(doc.edited ? [{ text: t('summary.edited') }] : [])
						],
						fillColor: '#e6f2f1',
						margin: [6, 5, 6, 5]
					}
				]
			]
		},
		layout: 'noBorders',
		margin: [0, 0, 0, base * 0.6]
	};

	// Alerts and allergies: never trimmed (spec §8).
	const danger: Content[] = [
		{ text: t('summary.alertsAndAllergies'), bold: true, fontSize: base + 1, margin: [0, 0, 0, 2] }
	];
	for (const key of MUST_SHOW) {
		for (const section of doc.sections.filter((s) => s.key === key)) {
			const { active, others, noneActive, inactive } = dangerContent(section, doc, ctx);
			danger.push({ text: sectionHeading(section, t), bold: true, margin: [0, 2, 0, 1] });
			if (section.state !== 'known') danger.push({ text: stateLabel(section, t), italics: true });
			if (noneActive)
				danger.push({
					text: t(key === 'allergies' ? 'patient.noActiveAllergies' : 'patient.noActiveAlerts'),
					italics: true
				});
			for (const m of [...active, ...others]) danger.push(itemLine(m, base));
			if (inactive > 0)
				danger.push({ text: t('summary.notActive', { count: inactive }), italics: true });
			if (section.unresolved.length > 0)
				danger.push({
					text: t('viewer.unresolvedInline', { count: section.unresolved.length }),
					bold: true
				});
			// An allergy written only as text is still an allergy: print the text.
			if (section.narrative && hasNoEntries(section))
				danger.push({ text: narrativeToText(section.narrative) });
			for (const m of scopedAbsentModels(section, doc, ctx)) danger.push({ text: scopedLine(m) });
		}
	}
	const dangerBox: Content = {
		table: { widths: ['*'], body: [[{ stack: danger, margin: [6, 4, 6, 4] }]] },
		layout: {
			hLineWidth: () => 1.5,
			vLineWidth: () => 1.5,
			hLineColor: () => '#b42318',
			vLineColor: () => '#b42318'
		},
		margin: [0, 0, 0, base * 0.6]
	};

	const body: Content[] = [];
	const notShown: string[] = [];
	for (const p of prepared) {
		const cap = plan.caps.get(p.section);
		body.push({ text: p.title, bold: true, fontSize: base + 1, margin: [0, base * 0.4, 0, 1] });
		if (p.section.unresolved.length)
			body.push({
				text: t('viewer.unresolvedInline', { count: p.section.unresolved.length }),
				bold: true
			});
		if (cap === 'omit') {
			body.push({ text: t('summary.sectionNotShown'), italics: true });
			notShown.push(p.shortTitle ?? p.title);
			continue;
		}
		if (p.models.length === 0) {
			body.push({ text: stateLabel(p.section, t), italics: true });
			if (p.narrative) body.push({ text: p.narrative });
			continue;
		}
		for (const m of scopedAbsentModels(p.section, doc, ctx)) body.push({ text: scopedLine(m) });
		const shown = cap === undefined ? p.others : p.others.slice(0, cap);
		for (const m of [...p.mustShow, ...shown]) body.push(itemLine(m, base));
		const hidden = p.others.length - shown.length;
		if (hidden > 0) {
			body.push({ text: t('summary.moreNotShown', { count: hidden }), italics: true });
			notShown.push(p.shortTitle ?? p.title);
		}
	}
	if (notShown.length)
		body.push({
			text: t('summary.notShown', { sections: [...new Set(notShown)].join(', ') }),
			bold: true,
			margin: [0, base * 0.6, 0, 0]
		});

	const generated = new Intl.DateTimeFormat(locale, {
		dateStyle: 'medium',
		timeStyle: 'short'
	}).format(now);
	const footerLine = [
		t('summary.generatedAt', { date: generated }),
		meta.dateLabel ? t('summary.sourceDate', { date: meta.dateLabel }) : undefined,
		`${t('document.version')}: ${meta.versionLabel}`,
		t('summary.notMedicalDevice')
	]
		.filter(Boolean)
		.join(' · ');

	return {
		pageSize: paperFor(locale, options.paper),
		pageMargins: [28, measured.continued ? 34 : 26, 28, 40],
		info: {
			title: options.title,
			subject: options.title,
			creator: 'International Patient Summary viewer',
			producer: 'pdfmake'
		},
		language: locale,
		defaultStyle: { font: FONTS[0], fontSize: base, lineHeight: 1.12 },
		header: measured.continued
			? () => ({
					text: t('summary.continued'),
					bold: true,
					alignment: 'center',
					margin: [28, 12, 28, 0],
					color: '#b42318'
				})
			: undefined,
		footer: (currentPage: number, pageCount: number) => {
			measured.pageCount = Math.max(measured.pageCount, pageCount);
			return {
				columns: [
					{ text: footerLine, fontSize: 7 },
					{
						text: t('summary.pageOf', { page: currentPage, count: pageCount }),
						fontSize: 7,
						alignment: 'right',
						width: 'auto'
					}
				],
				margin: [28, 10, 28, 0]
			};
		},
		content: [identity, dangerBox, ...body]
	};
}

/** Signs no bundled font can draw, which would all print as the same empty box. */
const SIGNS: Record<string, string> = { '≤': '<=', '≥': '>=', '≈': '~' };

/**
 * Text the bundled fonts can draw: the comparison signs in ASCII, and no
 * bidi control, such as the isolates that MF2 places around placeholders.
 */
export function printable(text: string): string {
	return text.replace(/\p{Bidi_Control}/gu, '').replace(/[≤≥≈]/g, (sign) => SIGNS[sign]);
}

function printableContent(node: Content): Content {
	if (typeof node === 'string') return printable(node);
	if (Array.isArray(node)) return node.map(printableContent);
	if (node && typeof node === 'object') {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(node))
			out[k] =
				typeof v === 'function' ? wrapFn(v as (...a: unknown[]) => unknown) : printableContent(v);
		return out;
	}
	return node;
}
function wrapFn(fn: (...a: unknown[]) => unknown) {
	return (...args: unknown[]) => printableContent(fn(...args));
}

/** The fonts, in the order they are tried for each character. */
const FONTS = ['NotoSans', 'NotoSansSC'];
const FONT_FILES = {
	NotoSans: {
		normal: 'NotoSans-Regular.ttf',
		bold: 'NotoSans-Bold.ttf',
		italics: 'NotoSans-Regular.ttf',
		bolditalics: 'NotoSans-Bold.ttf'
	},
	NotoSansSC: {
		normal: 'NotoSansSC-Regular.otf',
		bold: 'NotoSansSC-Regular.otf',
		italics: 'NotoSansSC-Regular.otf',
		bolditalics: 'NotoSansSC-Regular.otf'
	}
};

/** What `withFonts` met: the indexes of the fonts used, and -1 for a character none can draw. */
type Used = Set<number>;

/** Give each run of text the font that can draw it. */
function withFonts(node: Content, fonts: Draws[], used: Used): Content {
	const runs = (text: string): Content[] =>
		runsOf(text, fonts).map((run) => {
			used.add(run.font);
			return run.font > 0 ? { text: run.text, font: FONTS[run.font] } : run.text;
		});
	const inText = (text: Content): Content => {
		const parts = [text]
			.flat()
			.flatMap((part) => (typeof part === 'string' ? runs(part) : [walk(part)]));
		return parts.length === 1 && typeof text === 'string' && typeof parts[0] === 'string'
			? text
			: parts;
	};
	const walk = (n: Content): Content => {
		if (Array.isArray(n)) return n.map(walk);
		if (!n || typeof n !== 'object') return n;
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(n)) {
			if (k === 'text') out[k] = inText(v);
			else if (k === 'header' || k === 'footer')
				out[k] = v && ((...args: unknown[]) => walk((v as (...a: unknown[]) => unknown)(...args)));
			else out[k] = typeof v === 'function' ? v : walk(v);
		}
		return out;
	};
	return walk(node);
}

// Even the final plan keeps every current medicine in its original section.
function finalCap(p: PreparedSection): 0 | 'omit' {
	return p.mustShow.length ? 0 : 'omit';
}

// A narrative can be omitted as a whole, never shortened to a few words.
function canOmit(p: PreparedSection): boolean {
	return p.others.length > 0 || !!p.narrative;
}

/** The order in which plans are tried: shrink, then trim, then omit. */
export function* plans(prepared: PreparedSection[]): Generator<Plan> {
	for (const fontSize of FONT_SIZES) yield { fontSize, caps: new Map() };
	const floor = FONT_SIZES[FONT_SIZES.length - 1];
	const caps = new Map<IpsSection, number | 'omit'>();
	// Lowest priority first; only sections that have something to trim.
	const trimmable = [...prepared]
		.filter(canOmit)
		.sort((a, b) => pdfPriority(b.section.key) - pdfPriority(a.section.key));
	for (const limit of [3, 1]) {
		for (const p of trimmable) {
			if (p.others.length <= limit) continue;
			caps.set(p.section, limit);
			yield { fontSize: floor, caps: new Map(caps) };
		}
	}
	for (const p of trimmable) {
		caps.set(p.section, finalCap(p));
		yield { fontSize: floor, caps: new Map(caps) };
	}
}

async function measure(
	deps: PdfDeps,
	def: DocDefinition,
	measured: { pageCount: number }
): Promise<number> {
	measured.pageCount = 0;
	const out = deps.pdfMake.createPdf(def);
	const stream = await out.getStream();
	try {
		stream.end?.();
	} catch {
		// The stream is only needed for its layout.
	}
	return measured.pageCount;
}

export async function exportPdf(
	doc: IpsDocument,
	ctx: FormatContext,
	options: PdfOptions,
	deps: PdfDeps
): Promise<PdfResult> {
	const prepared = prepare(doc, ctx);
	const measured = { pageCount: 0, continued: false };

	const define = (plan: Plan, sections = prepared) =>
		printableContent(definition(doc, ctx, sections, plan, options, measured)) as DocDefinition;

	// Noto Sans always; Noto Sans SC only when Noto Sans lacks a character.
	const vfs: Record<string, string> = {};
	const load = async (name: keyof typeof FONT_FILES): Promise<Draws> => {
		const files = FONT_FILES[name];
		for (const file of new Set(Object.values(files))) vfs[file] = await deps.loadFont(file);
		return drawsOf(vfs[files.normal]);
	};
	const fonts = [await load('NotoSans')];
	const everything = define({ fontSize: FONT_SIZES[0], caps: new Map() });
	const probe: Used = new Set();
	withFonts([everything.content, everything.footer(1, 1)], fonts, probe);
	if (probe.has(-1)) fonts.push(await load('NotoSansSC'));
	deps.pdfMake.addVirtualFileSystem(vfs);
	deps.pdfMake.fonts = fonts.length > 1 ? { ...FONT_FILES } : { [FONTS[0]]: FONT_FILES.NotoSans };

	let used: Used = new Set();
	const build = (plan: Plan, sections = prepared): DocDefinition => {
		const def = define(plan, sections);
		used = new Set();
		withFonts(def.content, fonts, used);
		// Said on the page too: whoever is handed it never saw the warning before the download.
		if (used.has(-1))
			def.content.splice(1, 0, {
				text: ctx.t('summary.missingCharacters'),
				bold: true,
				color: '#b42318',
				margin: [0, 0, 0, plan.fontSize * 0.6]
			});
		return withFonts(def, fonts, used);
	};

	let chosen: Plan | undefined;
	let last: Plan = { fontSize: FONT_SIZES[0], caps: new Map() };
	for (const plan of plans(prepared)) {
		last = plan;
		const def = build(plan);
		// The footer callback writes into `measured`; the stripped copy wraps it.
		if ((await measure(deps, def, measured)) <= 1) {
			chosen = plan;
			break;
		}
		if (plan.fontSize === FONT_SIZES[0]) {
			// A lower bound, without optional rows or omission notices. If even
			// this overflows, no intermediate plan can fit on one page.
			const required = prepared
				.filter((p) => p.mustShow.length)
				.map((p) => ({
					...p,
					models: p.mustShow,
					others: []
				}));
			const floor: Plan = { fontSize: FONT_SIZES[FONT_SIZES.length - 1], caps: new Map() };
			if ((await measure(deps, build(floor, required), measured)) > 1) {
				for (const p of prepared) if (canOmit(p)) floor.caps.set(p.section, finalCap(p));
				last = floor;
				break;
			}
		}
	}
	let overflow = false;
	if (!chosen) {
		overflow = true;
		measured.continued = true;
		chosen = last;
	}
	const def = build(chosen);
	measured.pageCount = 0;
	const bytes = new Uint8Array(await deps.pdfMake.createPdf(def).getBuffer());
	// In the order the PDF prints them on its "Not shown on this page" line.
	const caps = chosen.caps;
	const notShown = prepared
		.filter((p) => {
			const cap = caps.get(p.section);
			return cap === 'omit' || (cap !== undefined && p.others.length > cap);
		})
		.map((p) => p.section.key);
	return {
		bytes,
		pageCount: measured.pageCount,
		overflow,
		notShown,
		fontSize: chosen.fontSize,
		cjk: used.has(1),
		missingCharacters: used.has(-1)
	};
}

/** The browser dependencies: pdfmake's browser build and the app's own font files. */
export async function browserPdfDeps(fontBaseUrl: string): Promise<PdfDeps> {
	const module = await import('pdfmake/build/pdfmake.js');
	const pdfMake = ((module as any).default ?? module) as PdfDeps['pdfMake'];
	return {
		pdfMake,
		async loadFont(file) {
			const response = await fetch(`${fontBaseUrl}${file}`);
			if (!response.ok) throw new Error(`font ${file}: HTTP ${response.status}`);
			const bytes = new Uint8Array(await response.arrayBuffer());
			let binary = '';
			for (let i = 0; i < bytes.length; i += 0x8000)
				binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
			return btoa(binary);
		}
	};
}
