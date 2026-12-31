<script lang="ts">
	// The patient banner (spec F-VIEW-1, tasks.md P4-T1), composed as the Lily
	// healthcare pattern describes: two identifiers (name with date of birth,
	// and the identifiers with their systems), age beside the date of birth,
	// and allergies and active alerts in a danger box that is never collapsed
	// (spec §8). Allergies go through AllergyRecordList, so "none known", "not
	// recorded" and "unavailable" never look alike.
	import {
		AddressographBox,
		AgeView,
		AllergyRecordList,
		AllergyRecordListItem,
		MedicalBanner,
		MedicalBannerBoxForDanger,
		RecordList,
		RecordListItem
	} from '@lilydesignsystem/svelte-headless';
	import ReactionSubstance from './ReactionSubstance.svelte';
	import { interfaceWords } from './interface-words.ts';
	import SourceLabel from './SourceLabel.svelte';
	import {
		dangerContent,
		scopedAbsentModels,
		stateLabel,
		type AlertModel,
		type AllergyModel,
		type EntryModel
	} from '#lib/fhir/models.ts';
	import { patientSummary } from '#lib/fhir/summary.ts';
	import type { IpsDocument, IpsSection } from '#lib/fhir/types.ts';
	import { currentLocale, formatContext, t } from '#lib/i18n.ts';

	let { doc }: { doc: IpsDocument } = $props();

	const ctx = $derived(formatContext());
	const patient = $derived(patientSummary(doc, ctx));
	const allergySections = $derived(doc.sections.filter((s) => s.key === 'allergies'));
	const alertSections = $derived(doc.sections.filter((s) => s.key === 'alerts'));

	/** The section's danger content, high-criticality allergies first. */
	function danger(section: IpsSection) {
		const content = dangerContent(section, doc, ctx);
		const allergies = content.active
			.filter((m): m is AllergyModel => m.kind === 'allergy')
			.sort((a, b) => Number(b.criticality === 'high') - Number(a.criticality === 'high'));
		const alerts = content.active.filter((m): m is AlertModel => m.kind === 'alert');
		return { ...content, allergies, alerts };
	}
</script>

<!-- Entries of another type, then scoped "no known" statements, in the document's words. -->
{#snippet rest(section: IpsSection, others: EntryModel[])}
	{#each [...others, ...scopedAbsentModels(section, doc, ctx)] as item, i (`${item.id}#${i}`)}
		<li>{item.title} <SourceLabel model={item} /></li>
	{/each}
{/snippet}

<!-- An entry that could not be found may be an allergy or an alert: say so here too. -->
{#snippet notFound(section: IpsSection)}
	{#if section.unresolved.length > 0}
		<p class="patient-danger-unresolved">
			<strong>{t('viewer.unresolvedInline', { count: section.unresolved.length })}</strong>
		</p>
	{/if}
{/snippet}

<MedicalBanner
	class="patient-banner"
	label={t('patient.bannerLabel')}
	data-deceased={patient.deceased || undefined}
>
	<AddressographBox class="patient-identity" label={t('patient.identityLabel')}>
		<p class="patient-name" lang={patient.name ? doc.language : undefined} dir="auto">
			{patient.name ?? t('patient.notStated')}
		</p>
		{#if patient.deceasedLabel}
			<p class="patient-deceased"><strong>{patient.deceasedLabel}</strong></p>
		{/if}
		<dl class="patient-facts">
			<div>
				<dt>{t('patient.birthDate')}</dt>
				<dd>
					{#if patient.birthDate}
						<time datetime={patient.birthDate}>{patient.birthDateLabel}</time>
						{#if patient.ageLabel}
							<span class="patient-age">
								(<AgeView label={t('patient.age')} value={patient.ageLabel} />)
							</span>
						{/if}
					{:else}
						{patient.birthDateLabel || t('patient.notStated')}
					{/if}
				</dd>
			</div>
			<div>
				<dt>{t('patient.gender')}</dt>
				<dd>{patient.genderLabel ?? t('patient.notStated')}</dd>
			</div>
			<div>
				<dt>{t('patient.identifiers')}</dt>
				<dd>
					{#if patient.identifiers.length > 0}
						<ul class="patient-identifiers">
							{#each patient.identifiers as id, i (i)}
								<li>
									<span class="patient-identifier-value">{id.value}</span>
									{#if id.system || id.type}
										<span class="patient-identifier-system">{id.type ?? id.system}</span>
									{/if}
								</li>
							{/each}
						</ul>
					{:else}
						{t('patient.notStated')}
					{/if}
				</dd>
			</div>
			{#if patient.contacts.length > 0}
				<div>
					<dt>{t('patient.contact')}</dt>
					<dd lang={doc.language}>{patient.contacts.join('; ')}</dd>
				</div>
			{/if}
		</dl>
	</AddressographBox>

	<MedicalBannerBoxForDanger class="patient-danger" label={t('patient.dangerLabel')}>
		<div class="patient-danger-group">
			<p class="patient-danger-heading"><strong>{t('patient.allergies')}</strong></p>
			{#each allergySections as section (section.id)}
				{const content = $derived(danger(section))}
				<AllergyRecordList
					status={section.state}
					statusLabel={section.state === 'known' ? t('patient.allergies') : stateLabel(section, t)}
					label={t('patient.allergies')}
					lang={section.state === 'known' ? doc.language : undefined}
				>
					{#each content.allergies as a, i (`${a.id}#${i}`)}
						<AllergyRecordListItem
							{@attach interfaceWords(currentLocale(), a.documentWords)}
							substance={a.title}
							reaction={a.reaction}
							severity={a.severity}
							severityLabel={a.severityLabel}
							criticality={a.criticality}
							criticalityLabel={a.criticalityLabel}
							verificationStatus={a.verificationStatus === 'confirmed'
								? undefined
								: a.verificationStatus}
							verificationStatusLabel={a.verificationStatus === 'confirmed'
								? undefined
								: a.verificationStatusLabel}
						>
							<ReactionSubstance model={a} />
							<SourceLabel model={a} />
						</AllergyRecordListItem>
					{/each}
					{#if content.noneActive}<li lang={currentLocale()}>
							{t('patient.noActiveAllergies')}
						</li>{/if}
					{@render rest(section, content.others)}
				</AllergyRecordList>
				{@render notFound(section)}
			{:else}
				<AllergyRecordList
					status="omitted"
					statusLabel={t('state.omitted')}
					label={t('patient.allergies')}
				/>
			{/each}
		</div>
		{#if alertSections.length}
			<div class="patient-danger-group">
				<p class="patient-danger-heading"><strong>{t('patient.alerts')}</strong></p>
				{#each alertSections as section (section.id)}
					{const content = $derived(danger(section))}
					<RecordList
						status={section.state}
						statusLabel={section.state === 'known' ? t('patient.alerts') : stateLabel(section, t)}
						label={t('patient.alerts')}
						lang={section.state === 'known' ? doc.language : undefined}
					>
						{#each content.alerts as alert, i (`${alert.id}#${i}`)}
							<RecordListItem
								{@attach interfaceWords(currentLocale(), alert.categoryLabel ? ['status'] : [])}
								status="active"
								statusLabel={alert.categoryLabel ?? alert.statusLabel}
							>
								<span class="record-title">{alert.title}</span>
								<SourceLabel model={alert} />
							</RecordListItem>
						{/each}
						{#if content.noneActive}<li lang={currentLocale()}>
								{t('patient.noActiveAlerts')}
							</li>{/if}
						{@render rest(section, content.others)}
					</RecordList>
					{@render notFound(section)}
				{/each}
			</div>
		{/if}
	</MedicalBannerBoxForDanger>
</MedicalBanner>
