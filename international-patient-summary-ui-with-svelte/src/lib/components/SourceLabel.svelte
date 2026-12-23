<script lang="ts">
	// "Stated by the patient" (spec F-ENTRY-4), wherever the entry is shown.
	import type { EntryModel } from '#lib/fhir/models.ts';
	import { currentLocale, t } from '#lib/i18n.ts';

	let { model }: { model: EntryModel } = $props();
</script>

{#if model.sourceLabel}
	<span class="record-detail" lang={currentLocale()}>
		{t('fields.source')}: {model.sourceLabel}
	</span>
{/if}
