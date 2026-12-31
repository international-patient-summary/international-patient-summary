<script lang="ts">
	// One observation's value through Lily ObservationView: value, unit, flag
	// in words, range and missing states, and (0.12) a meter beside a number
	// that has a numeric reference range. Panel components (blood pressure)
	// are listed under it.
	import { ObservationView } from '@lilydesignsystem/svelte-headless';
	import type { ObservationModel } from '#lib/fhir/models.ts';
	import { currentLocale, t } from '#lib/i18n.ts';
	import ObservationValue from './ObservationValue.svelte';
	import { interfaceWords } from '../interface-words.ts';

	let { model, label }: { model: ObservationModel; label?: string } = $props();
	const showMain = $derived(
		model.value !== '' ||
			model.flagLabel ||
			model.range ||
			model.status !== 'final' ||
			model.components.length === 0
	);
	// Any status but final comes with its words; Lily requires the pair.
	const status = $derived(
		model.status === 'final'
			? { status: model.status }
			: { status: model.status, statusLabel: model.statusLabel ?? t(`status.${model.status}`) }
	);
</script>

{#if showMain}
	<ObservationView
		{@attach interfaceWords(currentLocale())}
		{label}
		value={model.value}
		unit={model.unit}
		interpretation={model.interpretation}
		flagLabel={model.flagLabel}
		range={model.range ? `(${t('fields.referenceRange')}: ${model.range})` : undefined}
		meterValue={model.meter?.value}
		meterMin={model.meter?.min}
		meterMax={model.meter?.max}
		meterLow={model.meter?.low}
		meterHigh={model.meter?.high}
		{...status}
	/>
{/if}
{#if model.components.length > 0}
	<ul class="observation-components">
		{#each model.components as part, i (`${part.id}#${i}`)}
			<li>
				<span class="observation-component-name">{part.title}</span>
				{#if part.sourceLabel}<span lang={currentLocale()}>{part.sourceLabel}</span>{/if}
				<ObservationValue model={part} />
			</li>
		{/each}
	</ul>
{/if}
