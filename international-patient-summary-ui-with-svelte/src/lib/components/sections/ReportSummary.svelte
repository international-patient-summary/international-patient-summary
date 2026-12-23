<script lang="ts">
	// A report's status and conclusion, the same in a results table and a
	// record list (spec F-VIEW-4): "Preliminary" is never lost with the layout.
	import type { ReportModel } from '#lib/fhir/models.ts';
	import { currentLocale } from '#lib/i18n.ts';

	let { model, lang }: { model: ReportModel; lang?: string } = $props();
</script>

{#if model.statusLabel}<span class="status-text" lang={currentLocale()}>
		{model.statusLabel}
	</span>{/if}
{#if model.conclusion}<span class="hint report-conclusion" {lang} dir="auto">
		{model.conclusion}
	</span>{/if}
