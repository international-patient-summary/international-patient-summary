<script>
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import {
		dedupeByUrl,
		dedupeByUrlAndText,
		preferredSearchLocales,
		targetFromSearch,
		search
	} from '#lib/search.js';
	import { STORAGE_PREFIX } from '#lib/site.js';

	let { children } = $props();

	let target = $state('');
	let input = $state('');
	let results = $state(null);
	let failed = $state(false);
	/** @type {Promise<any> | null} */
	let manifestPromise = null;
	/** @type {Record<string, Promise<any[]>>} */
	let localeIndexPromises = Object.create(null);

	const homePath = resolve('');
	const basePrefix = homePath === '/' ? '' : homePath.replace(/\/$/, '');
	const onHome = $derived(
		page.url.pathname === homePath || (basePrefix !== '' && page.url.pathname === `${basePrefix}/`)
	);

	function readSavedLocale() {
		try {
			return typeof localStorage === 'undefined'
				? null
				: localStorage.getItem(`${STORAGE_PREFIX}.locale`);
		} catch {
			return null;
		}
	}

	function loadManifest() {
		manifestPromise ??= fetch(resolve('search-index.json')).then((r) => {
			if (!r.ok) throw new Error(String(r.status));
			return r.json();
		});
		return manifestPromise;
	}

	function loadLocaleIndex(code) {
		let pending = localeIndexPromises[code];
		if (!pending) {
			pending = fetch(resolve(`search-index/${code}.json`)).then((r) => {
				if (!r.ok) throw new Error(String(r.status));
				return r.json();
			});
			localeIndexPromises[code] = pending;
		}
		return pending;
	}

	async function runSearch(q) {
		const manifest = await loadManifest();
		const languages = [...(navigator.languages ?? [])];
		// Defensive compatibility if a legacy flat array index is served.
		if (Array.isArray(manifest)) {
			return search(manifest, q, 50, languages);
		}
		const savedLocale = readSavedLocale();
		const preferred = preferredSearchLocales(manifest, languages, savedLocale);
		const preferredLists = await Promise.all(preferred.map(loadLocaleIndex));
		const rankingLangs = savedLocale ? [savedLocale, ...languages] : languages;
		const localHits = search(dedupeByUrl(preferredLists), q, 50, rankingLangs);
		if (localHits.length > 0) return localHits;

		const remaining = (manifest.canonical ?? []).filter((code) => !preferred.includes(code));
		if (!remaining.length) return localHits;
		const otherLists = await Promise.all(remaining.map(loadLocaleIndex));
		return search(dedupeByUrlAndText([...preferredLists, ...otherLists]), q, 50, rankingLangs);
	}

	// Client-only: the home page is prerendered, so the query is read here.
	$effect(() => {
		target = onHome ? targetFromSearch(page.url.search) : '';
		input = target;
	});

	$effect(() => {
		const q = target;
		if (!q) {
			results = null;
			return;
		}
		failed = false;
		results = null;
		runSearch(q).then(
			(hits) => {
				if (q === target) results = hits;
			},
			() => {
				manifestPromise = null;
				localeIndexPromises = Object.create(null);
				if (q === target) failed = true;
			}
		);
	});

	function resultHref(url) {
		return url.startsWith('/') ? resolve(url.slice(1)) : url;
	}

	function submit(event) {
		event.preventDefault();
		const q = input.trim();
		goto(q ? `${homePath}?${encodeURIComponent(q).replace(/%20/g, '+')}` : homePath);
	}
</script>

{#if onHome}
	<form class="site-search" role="search" onsubmit={submit}>
		<label for="site-search-input">Search</label>
		<input id="site-search-input" type="search" bind:value={input} autocomplete="off" />
		<button type="submit">Search</button>
	</form>
{/if}

{#if target}
	<section class="site-search-results" aria-live="polite" aria-label="Search results">
		<h1>Search: {target}</h1>
		{#if failed}
			<p>The search index could not be loaded.</p>
		{:else if results === null}
			<p>Searching…</p>
		{:else if results.length === 0}
			<p>No results for “{target}”. <a href={homePath}>Back to the home page</a></p>
		{:else}
			<p>
				{results.length}{results.length === 50 ? '+' : ''} result{results.length === 1 ? '' : 's'}
			</p>
			<ol>
				{#each results as r (r.url)}
					<li>
						<a href={resultHref(r.url)} lang={r.locale}>{r.title}</a>
						<div class="site-search-url">{r.url}</div>
						<!-- eslint-disable-next-line svelte/no-at-html-tags -- search.js escapes the text before adding <mark> -->
						<p lang={r.locale}>{@html r.snippet}</p>
					</li>
				{/each}
			</ol>
		{/if}
	</section>
{:else}
	{@render children?.()}
{/if}

<style>
	.site-search {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
		margin: 0 0 1.5rem;
	}
	.site-search input {
		flex: 1 1 14rem;
		min-width: 0;
		padding: 0.4rem 0.6rem;
		font: inherit;
		color: inherit;
		background: transparent;
		border: 1px solid color-mix(in srgb, currentColor 40%, transparent);
		border-radius: 4px;
	}
	.site-search button {
		padding: 0.4rem 0.9rem;
		font: inherit;
		cursor: pointer;
	}
	.site-search-results ol {
		padding-left: 1.25rem;
	}
	.site-search-results li {
		margin: 0 0 1.25rem;
	}
	.site-search-url {
		font-size: 0.8em;
		opacity: 0.7;
		word-break: break-all;
	}
	.site-search-results li p {
		margin: 0.25rem 0 0;
	}
</style>
