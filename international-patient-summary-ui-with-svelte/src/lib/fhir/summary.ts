// Patient identity and document metadata, in words (spec F-VIEW-1, F-VIEW-2).
import type { FhirResource, Reference } from 'fhir/r4';
import {
	displayOf,
	formatAge,
	formatCalendarDate,
	formatFhirDate,
	formatHumanName,
	formatIdentifier,
	nonblank,
	type IdentifierLabel
} from './format.ts';
import { wordOr } from './models.ts';
import type { FormatContext, IpsDocument, Translate } from './types.ts';

export interface PatientSummary {
	name?: string;
	birthDate?: string;
	birthDateLabel?: string;
	ageLabel?: string;
	genderLabel?: string;
	identifiers: IdentifierLabel[];
	deceased: boolean;
	deceasedLabel?: string;
	contacts: string[];
	address?: string;
}

const USE_RANK: Record<string, number> = { official: 0, usual: 1 };

/** The one the one-page PDF prints: a current one, or else an old one, said to be old. */
export function primaryIdentifier(
	doc: IpsDocument,
	t: Translate,
	at: Date = new Date()
): IdentifierLabel | undefined {
	const today = at.toISOString().slice(0, 10);
	const ranked = (doc.patient?.identifier ?? []).flatMap((i) => {
		const label = formatIdentifier(i);
		if (!label) return [];
		const end = i.period?.end;
		const old = i.use === 'old' || (typeof end === 'string' && end < today.slice(0, end.length));
		return [{ label, old, rank: old ? 3 : (USE_RANK[i.use ?? ''] ?? 2) }];
	});
	const [first] = ranked.sort((a, b) => a.rank - b.rank);
	if (!first?.old) return first?.label;
	return { ...first.label, value: t('patient.oldIdentifier', { value: first.label.value }) };
}

export function patientSummary(
	doc: IpsDocument,
	ctx: FormatContext,
	at: Date = new Date()
): PatientSummary {
	const { t, locale } = ctx;
	const p = doc.patient;
	if (!p) return { identifiers: [], deceased: false, contacts: [] };
	const deceased = p.deceasedBoolean === true || typeof p.deceasedDateTime === 'string';
	const contacts = [
		...(p.telecom ?? []).map((c) => c.value).filter((v): v is string => !!v),
		...(p.contact ?? [])
			.map((c) => {
				const name = formatHumanName(c.name ? [c.name] : undefined);
				const relation = c.relationship
					?.map((r) => displayOf(r))
					.filter(Boolean)
					.join(', ');
				const phone = c.telecom
					?.map((x) => x.value)
					.filter(Boolean)
					.join(', ');
				return [name, relation ? `(${relation})` : undefined, phone].filter(Boolean).join(' ');
			})
			.filter(Boolean)
	];
	const address = p.address?.[0];
	const birthDate = typeof p.birthDate === 'string' ? p.birthDate : undefined;
	const birthDateLabel = formatCalendarDate(birthDate, locale);
	return {
		name: formatHumanName(p.name),
		birthDate: birthDateLabel ? birthDate : undefined,
		birthDateLabel: birthDateLabel ?? birthDate,
		ageLabel: deceased ? undefined : formatAge(birthDate, t, at),
		genderLabel: p.gender ? wordOr(t, `gender.${p.gender}`, p.gender) : undefined,
		identifiers: (p.identifier ?? [])
			.map((i) => formatIdentifier(i))
			.filter((i): i is IdentifierLabel => !!i),
		deceased,
		deceasedLabel: deceased
			? p.deceasedDateTime
				? t('patient.deceasedOn', {
						date: formatFhirDate(p.deceasedDateTime, locale) ?? p.deceasedDateTime
					})
				: t('patient.deceased')
			: undefined,
		contacts,
		address: address
			? (address.text ??
				([...(address.line ?? []), address.city, address.postalCode, address.country]
					.filter(Boolean)
					.join(', ') ||
					undefined))
			: undefined
	};
}

function nameOfResource(
	resource: FhirResource | undefined,
	doc: IpsDocument,
	visited: Set<FhirResource> = new Set()
): string | undefined {
	if (!resource || visited.has(resource)) return undefined;
	visited.add(resource);
	switch (resource.resourceType) {
		case 'Practitioner':
		case 'Patient':
		case 'RelatedPerson':
			return formatHumanName(resource.name);
		case 'Organization':
			return nonblank(resource.name);
		case 'Device':
			return (
				resource.deviceName?.map((item) => nonblank(item?.name)).find(Boolean) ??
				displayOf(resource.type)
			);
		case 'PractitionerRole': {
			const who = nameOfResource(
				doc.resolve(resource.practitioner?.reference, undefined, resource),
				doc,
				visited
			);
			const org = nameOfResource(
				doc.resolve(resource.organization?.reference, undefined, resource),
				doc,
				visited
			);
			const role = resource.code
				?.map((c) => displayOf(c))
				.filter(Boolean)
				.join(', ');
			return (
				[who, role ? `(${role})` : undefined, org ? `— ${org}` : undefined]
					.filter(Boolean)
					.join(' ') || undefined
			);
		}
		default:
			return undefined;
	}
}

export function referenceName(
	ref: Reference | undefined,
	doc: IpsDocument,
	from?: FhirResource
): string | undefined {
	if (!ref) return undefined;
	const target = doc.resolve(ref.reference, undefined, from);
	return nameOfResource(target, doc) ?? nonblank(ref.display) ?? nonblank(ref.reference);
}

export interface DocumentSummary {
	title?: string;
	date?: string;
	dateLabel?: string;
	authors: string[];
	custodian?: string;
	attesters: string[];
	confidentialityLabel?: string;
	language?: string;
	languageLabel?: string;
	versionLabel: string;
	statusLabel?: string;
	identifier?: string;
}

const CONFIDENTIALITY = new Set(['U', 'L', 'M', 'N', 'R', 'V']);

export function documentSummary(doc: IpsDocument, ctx: FormatContext): DocumentSummary {
	const { t, locale } = ctx;
	const c = doc.composition;
	let languageLabel: string | undefined;
	if (doc.language) {
		try {
			languageLabel = new Intl.DisplayNames([locale], { type: 'language' }).of(doc.language);
		} catch {
			languageLabel = doc.language;
		}
	}
	const identifier = c.identifier?.value ?? doc.bundle.identifier?.value;
	return {
		title: c.title,
		date: c.date,
		dateLabel: formatFhirDate(c.date, locale),
		authors: (c.author ?? []).map((a) => referenceName(a, doc, c)).filter((s): s is string => !!s),
		custodian: referenceName(c.custodian, doc, c),
		attesters: (c.attester ?? [])
			.map((a) => {
				const who = referenceName(a.party, doc, c);
				const mode = a.mode ? wordOr(t, `attestationMode.${a.mode}`, a.mode) : undefined;
				const when = formatFhirDate(a.time, locale);
				return [who, mode ? `(${mode})` : undefined, when].filter(Boolean).join(' ');
			})
			.filter(Boolean),
		confidentialityLabel: c.confidentiality
			? CONFIDENTIALITY.has(c.confidentiality)
				? t(`confidentiality.${c.confidentiality}`)
				: c.confidentiality
			: undefined,
		language: doc.language,
		languageLabel: languageLabel && doc.language ? `${languageLabel} (${doc.language})` : undefined,
		versionLabel: doc.version
			? t('document.versionStated', { version: doc.version })
			: doc.declaresIps
				? t('document.versionNotStated')
				: t('document.versionNoProfile'),
		statusLabel: c.status ? wordOr(t, `status.${c.status}`, c.status) : undefined,
		identifier
	};
}
