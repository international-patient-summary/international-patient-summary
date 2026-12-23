<script lang="ts">
	// "Edit" on one allergy, problem or medication statement (spec §6.12): the
	// Lily record editor over what the entry shows. Nothing here checks that a
	// change is clinically right, and the dialog says so.
	import { Button } from '@lilydesignsystem/svelte-headless';
	import {
		createRecordDraft,
		localToday,
		RecordEditor,
		RecordEditorDialog,
		type RecordDraft,
		type RecordField
	} from '@lilydesignsystem/svelte-record-editor';
	import { tick } from 'svelte';
	import {
		ACTIVE_CONDITION,
		ENTERED_IN_ERROR,
		entryFields,
		type EditableEntry,
		type EntryField,
		type EntryPart,
		type EntryPatch
	} from '#lib/fhir/entry-edit.ts';
	import { formatCalendarDate } from '#lib/fhir/format.ts';
	import type { EntryModel } from '#lib/fhir/models.ts';
	import type { IpsDocument } from '#lib/fhir/types.ts';
	import { currentLocale, formatContext, t } from '#lib/i18n.ts';
	import { viewer } from '#lib/state.svelte.ts';

	let { model, doc }: { model: EntryModel; doc: IpsDocument } = $props();

	const id = $props.id();
	const buttonId = `edit-entry-${id}`;
	const DATES: EntryPart[] = ['onset', 'abatement', 'effective', 'start', 'end'];
	const NAMES: Record<string, string> = {
		allergy: 'substance',
		problem: 'condition',
		medication: 'medication'
	};

	const fields = $derived(
		// An entry of a known type shown generically could not be read, so it is not edited.
		viewer.doc === doc && model.kind !== 'generic'
			? entryFields(model.resource, doc, formatContext())
			: undefined
	);
	const heading = $derived(t('editEntry.heading', { title: model.title }));
	let draft = $state.raw<RecordDraft<EntryPart> | undefined>(undefined);

	function labelOf(key: EntryPart): string {
		if (key === 'start' || key === 'end') return t(`editEntry.${key}`);
		return t(`fields.${key === 'name' ? NAMES[model.kind] : key}`);
	}

	/** A code in the words the entry shows; one the viewer has no word for as it is. */
	function wordOf(key: EntryPart, value: string): string {
		if (!value) return t('values.notStated');
		if (DATES.includes(key) || ['name', 'reaction', 'dosage'].includes(key)) return value;
		const word = key === 'severity' || key === 'criticality' ? key : 'status';
		const label = t(`${word}.${value}`);
		return label === `${word}.${value}` ? value : label;
	}

	function hintOf(key: EntryPart): string | undefined {
		if (key === 'name') return t('editEntry.nameHint');
		if (key === 'dosage') return t('editEntry.dosageHint');
		if (DATES.includes(key)) return t('editEntry.dateHint');
		const hints = [];
		if (model.kind === 'allergy' && (key === 'clinicalStatus' || key === 'verificationStatus'))
			hints.push(t('editEntry.allergyStatusHint'));
		if (key === 'verificationStatus') hints.push(t('editEntry.verificationHint'));
		return hints.join(' ') || undefined;
	}

	/** True when `end` is wholly before `start`, at the precision both have. */
	function isBefore(end: string, start: string): boolean {
		const length = Math.min(end.length, start.length, 10);
		return end.slice(0, length) < start.slice(0, length);
	}

	function dateError(key: EntryPart, value: string, all: Record<string, string>, typed: boolean) {
		if (!value) return undefined;
		// What the document has, such as a time of day, is not the person's to correct.
		if (typed && !formatCalendarDate(value, 'en')) return t('edit.errors.birthDateInvalid');
		// A course of medicine can be planned; the rest has happened.
		if (
			typed &&
			(key === 'onset' || key === 'abatement') &&
			value > localToday().slice(0, value.length)
		)
			return t('editEntry.errors.dateFuture');
		const start = key === 'abatement' ? all.onset : key === 'end' ? all.start : '';
		return start && isBefore(value, start) ? t('editEntry.errors.endBeforeStart') : undefined;
	}

	function errorOf(
		{ key, value: before }: EntryField,
		value: string,
		all: Record<string, string>,
		opened: Record<string, string>
	): string | undefined {
		const changed = (...keys: string[]) => keys.some((k) => all[k] !== opened[k]);
		if (key === 'name') return before && !value ? t('edit.errors.nameRequired') : undefined;
		if (key === 'reaction')
			return !value && all.severity && changed('reaction', 'severity')
				? t('editEntry.errors.reactionRequired')
				: undefined;
		if (key === 'clinicalStatus')
			return !value && all.verificationStatus !== ENTERED_IN_ERROR && changed('verificationStatus')
				? t('editEntry.errors.statusRequired')
				: undefined;
		if (!DATES.includes(key)) return undefined;
		if (
			key === 'abatement' &&
			value &&
			changed('abatement', 'clinicalStatus') &&
			all.verificationStatus !== ENTERED_IN_ERROR &&
			ACTIVE_CONDITION.includes(all.clinicalStatus)
		)
			return t('editEntry.errors.activeResolved');
		const pair = key === 'abatement' ? ['onset'] : key === 'end' ? ['start'] : [];
		return changed(key, ...pair) ? dateError(key, value, all, changed(key)) : undefined;
	}

	function recordField(field: EntryField, opened: Record<string, string>): RecordField<EntryPart> {
		const { key, value, options } = field;
		const base = { key, label: labelOf(key), hint: hintOf(key) };
		const validate = (next: string, context: { draft: object }) =>
			errorOf(field, next, { ...context.draft } as Record<string, string>, opened);
		if (options)
			return {
				...base,
				kind: 'choice',
				// What the document has stays a choice, even when FHIR has no such code.
				options: [...(options.includes(value) ? [] : [value]), ...options].map((code) => ({
					value: code,
					label: wordOf(key, code)
				})),
				validate
			};
		// The browser keeps none of it as form history, and sends none of it to a spelling service.
		const attributes = { autocomplete: 'off', spellcheck: 'false' };
		if (key === 'dosage') return { ...base, kind: 'paragraph', attributes, validate };
		return { ...base, kind: 'text', attributes, validate };
	}

	function edit() {
		const opened = Object.fromEntries(fields!.map((f) => [f.key, f.value]));
		draft = createRecordDraft(
			fields!.map((f) => recordField(f, opened)),
			opened
		);
	}

	async function close() {
		draft = undefined;
		await tick();
		document.getElementById(buttonId)?.focus();
	}

	function confirm(patch: EntryPatch) {
		const changes = fields!
			.filter((f) => patch[f.key] !== undefined)
			.map((f) =>
				t('editEntry.change', {
					title: labelOf(f.key),
					from: wordOf(f.key, f.value),
					to: wordOf(f.key, patch[f.key]!)
				})
			)
			.join(' ');
		const note = t('editEntry.changed', {
			title: model.title,
			date: formatCalendarDate(localToday(), currentLocale()) ?? localToday(),
			changes
		});
		viewer.editEntry(model.resource as EditableEntry, patch, {
			// Kept in the document, where the marks around each value have no use.
			text: note.replace(/[\u{2066}-\u{2069}]/gu, ''),
			locale: currentLocale()
		});
		void close();
	}
</script>

{#if fields}
	<div class="edit-entry" lang={currentLocale()}>
		<Button id={buttonId} onclick={edit} aria-label={heading}>{t('editEntry.button')}</Button>
		{#if draft}
			<RecordEditorDialog open {heading} closeLabel={t('edit.close')} onrequestclose={close}>
				<p class="edit-patient-note"><strong>{t('editEntry.advice')}</strong></p>
				<p class="edit-patient-note">{t('editEntry.note')}</p>
				<RecordEditor
					{draft}
					label={heading}
					confirmLabel={t('edit.done')}
					cancelLabel={t('edit.cancel')}
					onconfirm={({ patch }) => confirm(patch)}
					oncancel={close}
				/>
			</RecordEditorDialog>
		{/if}
	</div>
{/if}
