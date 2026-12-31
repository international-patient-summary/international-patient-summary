<script lang="ts">
	// The substances an allergy's reactions name, beside the entry's own name (spec
	// F-VIEW-4). The label is the interface's; the words are the document's.
	import type { AllergyModel } from '#lib/fhir/models.ts';
	import { currentLocale, t } from '#lib/i18n.ts';

	let { model }: { model: AllergyModel } = $props();
</script>

{#if model.reactionSubstance}<span class="record-detail reaction-substance">
		<span lang={currentLocale()}>{t('fields.reactionSubstance')}:</span>
		{model.reactionSubstance}
	</span>{/if}
