<script lang="ts">
	// What must be said beside an entry wherever it is shown: an order not to
	// give or do, a part that could not be read (spec F-VIEW-4), and "Stated by
	// the patient" (F-ENTRY-4).
	import type { EntryModel } from '#lib/fhir/models.ts';
	import { currentLocale, t } from '#lib/i18n.ts';

	let { model }: { model: EntryModel } = $props();
</script>

{#if model.notToBeDone}
	<strong class="record-detail not-to-be-done" lang={currentLocale()}>
		{model.notToBeDone}
	</strong>
{/if}
{#if model.notice}
	<strong class="record-detail entry-notice" lang={currentLocale()}>{model.notice}</strong>
{/if}
{#if model.sourceLabel}
	<span class="record-detail" lang={currentLocale()}>
		{t('fields.source')}: {model.sourceLabel}
	</span>
{/if}
