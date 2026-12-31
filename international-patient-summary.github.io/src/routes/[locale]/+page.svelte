<script>
	import { resolve } from '$app/paths';
	import {
		ArticleLayout,
		ContentsList,
		ContentsListItem,
		ContentsNav
	} from '@lilydesignsystem/svelte-headless';
	import JsonLd from '#lib/JsonLd.svelte';
	import { localeJsonLd } from '#lib/schema.js';
	import { ui } from '#lib/i18n.js';
	import { SITE_TITLE, SITE_URL } from '#lib/site.js';

	let { data } = $props();
	const t = $derived(ui(data.locale));

	// Only h2s make the on-this-page list; h3s are linkable but would make the
	// list longer than some of the sections it points at.
	const sections = $derived(data.headings.filter((heading) => heading.depth === 2));
	const hreflangOf = (code) => (code.endsWith('-001') ? code.slice(0, -4) : code);
	const schema = $derived(
		localeJsonLd({
			locale: data.locale,
			inLanguage: hreflangOf(data.locale),
			title: data.title,
			summary: data.summary,
			sections
		})
	);
</script>

<JsonLd {schema} />

<svelte:head>
	<title>{data.title.startsWith(SITE_TITLE) ? data.title : `${data.title} — ${SITE_TITLE}`}</title>
	<meta name="description" content={data.summary} />
	<link rel="canonical" href="{SITE_URL}/{data.canonical}/" />
	{#each data.allLocales as code (code)}
		<link rel="alternate" hreflang={hreflangOf(code)} href="{SITE_URL}/{code}/" />
	{/each}
	<link rel="alternate" hreflang="x-default" href="{SITE_URL}/en-001/" />
</svelte:head>

<div class="page page-topic">
	<ArticleLayout class="topic" label={data.title}>
		<header class="topic-header hero">
			<h1>{data.title}</h1>
			<p class="hero-tagline">{data.hero.tagline}</p>
			<p class="hero-intro">{data.summary}</p>
			<p class="hero-translations" data-search-skip>
				{data.hero.language}:
				{#each data.languages as language, i (language.code)}
					<a
						href={resolve(`${language.code}/`)}
						lang={language.code.split('-')[0]}
						hreflang={language.code.split('-')[0]}
					>
						{language.label}
					</a>{i < data.languages.length - 1 ? ', ' : ''}
				{/each}
			</p>
		</header>

		{#if sections.length}
			<ContentsNav class="topic-contents" label={t.onThisPage}>
				<p class="topic-contents-title">{t.onThisPage}</p>
				<ContentsList>
					{#each sections as section (section.id)}
						<ContentsListItem><a href="#{section.id}">{section.text}</a></ContentsListItem>
					{/each}
				</ContentsList>
			</ContentsNav>
		{/if}

		<div class="prose">
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- vendored Markdown, rendered at build time -->
			{@html data.html}
		</div>
	</ArticleLayout>
</div>
