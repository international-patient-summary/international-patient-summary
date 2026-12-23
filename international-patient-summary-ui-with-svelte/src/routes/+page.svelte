<script lang="ts">
	// The viewer page: the loader until a document is open, then the summary.
	// `/?example=<id>` opens a bundled example (used by the Examples page).
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import Loader from '#lib/components/Loader.svelte';
	import Viewer from '#lib/components/Viewer.svelte';
	import { isExampleId } from '#lib/examples.ts';
	import { loadExample } from '#lib/fhir/load.ts';
	import { t } from '#lib/i18n.ts';
	import { viewer } from '#lib/state.svelte.ts';

	$effect(() => {
		const id = page.url.searchParams.get('example');
		if (!isExampleId(id)) return;
		untrack(() => {
			// Consume the link now so a late fetch cannot navigate back to Home.
			const url = new URL(page.url.href);
			url.searchParams.delete('example');
			void goto(url, { replace: true, reset: false });
			void viewer.load((signal) =>
				loadExample(asset(`examples/${id}.json`), t(`examples.${id}.name`), fetch, signal)
			);
		});
	});

	onDestroy(() => viewer.cancelLoad());
</script>

<svelte:head>
	<!-- Its own, or coming here from another page leaves that page's title. Never the patient's name. -->
	<title>{t('app.title')}</title>
</svelte:head>

{#if viewer.doc}
	<Viewer doc={viewer.doc} />
{:else}
	<Loader />
{/if}
