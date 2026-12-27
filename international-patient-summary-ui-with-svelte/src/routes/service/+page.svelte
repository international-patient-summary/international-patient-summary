<script lang="ts">
	// The person's own service (spec §6.10, tasks.md P9-T8): sign in with its
	// access key, store a summary, list what it holds, open one in the viewer,
	// delete one, and sign out.
	import {
		Button,
		DocumentList,
		DocumentListItem,
		Field,
		FileUpload,
		Form,
		InformationCallout,
		Loading,
		PasswordInput
	} from '@lilydesignsystem/svelte-headless';
	import { tick } from 'svelte';
	import ErrorList from '#lib/components/ErrorList.svelte';
	import Viewer from '#lib/components/Viewer.svelte';
	import { formatFhirDate } from '#lib/fhir/format.ts';
	import { currentLocale, t } from '#lib/i18n.ts';
	import { remote } from '#lib/remote.svelte.ts';
	import { viewer } from '#lib/state.svelte.ts';

	let key = $state('');

	async function signIn(event: Event) {
		event.preventDefault();
		const entered = key;
		// The key leaves the field as soon as it is used.
		if (await remote.signIn(entered)) key = '';
	}

	function store(files: FileList | null | undefined) {
		const file = files?.[0];
		if (file) void remote.store(file);
	}

	let confirmingDelete = $state<string | undefined>(undefined);

	// Each step replaces the button that was used, so focus moves to the one in its place.
	async function askRemove(id: string | undefined, focusOn: string) {
		confirmingDelete = id;
		await tick();
		document.getElementById(focusOn)?.focus();
	}

	async function confirmRemove(id: string) {
		confirmingDelete = undefined;
		await remote.remove(id);
		await tick();
		const left = document.getElementById(`delete-${id}`);
		(left ?? document.getElementById('service-summaries-heading'))?.focus();
	}

	// Only a document this page opened: one open on Home stays Home's.
	const viewing = $derived(
		remote.signedIn && !!viewer.doc && viewer.loaded?.source.kind === 'service'
	);
</script>

<svelte:head>
	<title>{t('service.heading')} — {t('app.title')}</title>
</svelte:head>

<div class="tour-page service-page">
	{#if !viewing}
		<h1>{t('service.heading')}</h1>
		<p>{t('service.intro')}</p>
		<InformationCallout class="tour-callout" label={t('service.calloutLabel')}>
			<p>{remote.config ? t('service.privacy') : t('service.notConfigured')}</p>
		</InformationCallout>
	{/if}

	{#if remote.busy}
		<Loading class="loader-busy" label={t('service.loading')}>
			<span class="loading-spinner" aria-hidden="true"></span>
			<span>{t('service.loading')}</span>
		</Loading>
	{/if}

	{#if remote.error}
		<p class="tour-error" role="alert">{t(`service.errors.${remote.error}`)}</p>
	{/if}

	<ErrorList errors={remote.openErrors} />

	{#if remote.config && !remote.signedIn}
		<Form class="loader-form" label={t('service.signInForm')} onsubmit={signIn}>
			<Field label={t('service.key')} inputId="service-key" description={t('service.keyHint')}>
				{#snippet children({ id, describedBy, invalid })}
					<PasswordInput
						{id}
						label={t('service.key')}
						bind:value={key}
						required
						autocomplete="current-password"
						aria-describedby={describedBy}
						aria-invalid={invalid}
					/>
				{/snippet}
			</Field>
			<Button type="submit" disabled={remote.busy}>{t('service.signIn')}</Button>
		</Form>
	{:else if remote.signedIn}
		<div class="tour-account">
			<p>{t('service.signedIn')}</p>
			{#if viewing}
				<Button onclick={() => viewer.clear()}>{t('service.view.back')}</Button>
			{/if}
			<Button onclick={() => remote.signOut()}>{t('service.signOut')}</Button>
		</div>

		{#if viewing && viewer.doc}
			<Viewer doc={viewer.doc} />
		{:else}
			<section class="service-store" aria-labelledby="service-store-heading">
				<h2 id="service-store-heading">{t('service.store.heading')}</h2>
				<FileUpload
					class="loader-file"
					label={t('service.store.label')}
					accept=".json,.yaml,.yml,application/json,application/fhir+json,application/yaml"
					onchange={store}
					selectedLabel={(count: number) => t('loader.fileSelected', { count })}
				/>
			</section>

			<section class="tour-summaries" aria-labelledby="service-summaries-heading">
				<h2 id="service-summaries-heading" tabindex="-1">{t('service.summaries.heading')}</h2>
				{#if remote.listNotice}
					<p role="status">{t(`service.summaries.${remote.listNotice}`)}</p>
				{/if}
				{#if remote.summaries.length}
					<DocumentList class="example-cards" label={t('service.summaries.list')}>
						{#each remote.summaries as summary (summary.id)}
							{const title = $derived(summary.title ?? t('service.summaries.untitled'))}
							{const name = $derived(summary.patient ?? title)}
							<DocumentListItem class="example-card">
								<h3>{name}</h3>
								{#if summary.patient}<p>{title}</p>{/if}
								{#if summary.date}
									<p>
										{t('service.summaries.date', {
											date: formatFhirDate(summary.date, currentLocale()) ?? summary.date
										})}
									</p>
								{/if}
								<div class="tour-actions">
									<Button
										label={t('service.summaries.openNamed', { title: name })}
										disabled={remote.busy}
										onclick={() => remote.open(summary)}
									>
										{t('service.summaries.open')}
									</Button>
									{#if confirmingDelete === summary.id}
										<Button
											class="tour-delete"
											id="delete-{summary.id}"
											label={t('service.summaries.confirmDeleteNamed', { title: name })}
											disabled={remote.busy}
											onclick={() => confirmRemove(summary.id)}
										>
											{t('service.summaries.confirmDelete')}
										</Button>
										<Button
											disabled={remote.busy}
											onclick={() => askRemove(undefined, `delete-${summary.id}`)}
										>
											{t('service.summaries.cancelDelete')}
										</Button>
									{:else}
										<Button
											class="tour-delete"
											label={t('service.summaries.deleteNamed', { title: name })}
											id="delete-{summary.id}"
											disabled={remote.busy}
											onclick={() => askRemove(summary.id, `delete-${summary.id}`)}
										>
											{t('service.summaries.delete')}
										</Button>
									{/if}
								</div>
							</DocumentListItem>
						{/each}
					</DocumentList>
				{:else if !remote.busy && !remote.listNotice}
					<p>{t('service.summaries.empty')}</p>
				{/if}
				<Button disabled={remote.busy} onclick={() => remote.refresh()}>
					{t('service.summaries.refresh')}
				</Button>
			</section>
		{/if}
	{/if}
</div>
