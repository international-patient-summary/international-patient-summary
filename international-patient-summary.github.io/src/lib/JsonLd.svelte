<script>
	import { serializeJsonLd } from '#lib/schema.js';

	let { schema } = $props();
	const json = $derived(serializeJsonLd(schema));
</script>

<svelte:head>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- schema.js escapes <, > and & before embedding JSON-LD -->
	{@html `<script type="application/ld+json">${json}${'<'}/script>`}
</svelte:head>
