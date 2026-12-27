<script lang="ts">
	// "Save to service" (spec §6.10, F-SIGN-7): when this tab is signed in to
	// the service, store the document open in the viewer, exactly as it was
	// loaded or with its patient details edited here. Shown only for a document
	// the service does not hold as it is; its confirmation or error is only ever
	// this document's.
	import { Button } from '@lilydesignsystem/svelte-headless';
	import { t } from '#lib/i18n.ts';
	import { remote } from '#lib/remote.svelte.ts';
	import { viewer } from '#lib/state.svelte.ts';

	const saveable = $derived(
		!!viewer.loaded &&
			(viewer.loaded.source.kind !== 'service' || !!viewer.loaded.edited) &&
			viewer.loaded.source.kind !== 'tour'
	);
	const offered = $derived(remote.signedIn && saveable);
	const result = $derived(
		saveable && remote.saveResult && remote.saveResult.for.deref() === viewer.loaded
			? remote.saveResult
			: undefined
	);
</script>

{#if (offered || result) && viewer.loaded}
	{const loaded = $derived(viewer.loaded)}
	<div class="save-to-service">
		{#if offered}
			<Button disabled={remote.busy || !!result?.id} onclick={() => remote.save(loaded)}>
				{t(loaded.edited ? 'service.save.copy' : 'service.save.button')}
			</Button>
		{/if}
		<p class="hint" role="status">
			{#if result?.id}{t('service.save.done')}{/if}
		</p>
		{#if result?.error}
			<p class="tour-error" role="alert">{t(`service.errors.${result.error}`)}</p>
		{/if}
	</div>
{/if}
