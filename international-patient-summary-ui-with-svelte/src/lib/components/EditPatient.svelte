<script lang="ts">
	// "Edit patient details" (spec §6.11): the Lily record editor over the open
	// document's patient. Done shows an edited copy, in memory only; keeping it
	// is the person's own export or save. Clinical entries are never edited.
	import { Button } from '@lilydesignsystem/svelte-headless';
	import {
		createRecordDraft,
		localToday,
		RecordEditor,
		RecordEditorDialog,
		type RecordDraft,
		type RecordField
	} from '@lilydesignsystem/svelte-record-editor';
	import { formatCalendarDate } from '#lib/fhir/format.ts';
	import { patientFields, type PatientField } from '#lib/fhir/patient-edit.ts';
	import type { IpsDocument } from '#lib/fhir/types.ts';
	import { t } from '#lib/i18n.ts';
	import { viewer } from '#lib/state.svelte.ts';

	let { doc }: { doc: IpsDocument } = $props();

	const BUTTON_ID = 'edit-patient';
	const GENDERS = ['female', 'male', 'other', 'unknown'];

	let draft = $state.raw<RecordDraft<string> | undefined>(undefined);

	function labelOf({ part, number }: PatientField): string {
		const label =
			part === 'name' || part === 'birthDate' || part === 'gender'
				? t(`patient.${part}`)
				: t(`edit.${part}`);
		return number ? t('edit.numbered', { title: label, step: number }) : label;
	}

	function birthDateError(value: string, changed: boolean): string | undefined {
		if (!changed) return undefined;
		if (!value) return t('edit.errors.birthDateRequired');
		if (!formatCalendarDate(value, 'en')) return t('edit.errors.birthDateInvalid');
		// A partial date is compared at its own precision.
		if (value > localToday().slice(0, value.length)) return t('edit.errors.birthDateFuture');
		return undefined;
	}

	function recordField(field: PatientField, hadName: boolean): RecordField<string> {
		const { key, part, value } = field;
		const base = { key, label: labelOf(field) };
		if (part === 'gender')
			return {
				...base,
				kind: 'choice',
				options: [
					...(value ? [] : [{ value: '', label: t('patient.notStated') }]),
					...GENDERS.map((code) => ({ value: code, label: t(`gender.${code}`) }))
				]
			};
		// The browser keeps none of it as form history, and sends none of it to a spelling service.
		const attributes = { autocomplete: 'off', spellcheck: 'false' };
		if (part === 'birthDate')
			return {
				...base,
				kind: 'text',
				hint: t('edit.birthDateHint'),
				attributes,
				validate: (next, { changed }) => birthDateError(next, changed)
			};
		if (part === 'given' || part === 'name')
			return {
				...base,
				kind: 'text',
				attributes,
				validate: (next, { draft }) =>
					hadName && !next && !draft.family ? t('edit.errors.nameRequired') : undefined
			};
		if (part === 'email')
			return {
				...base,
				kind: 'text',
				attributes: { ...attributes, inputmode: 'email' },
				validate: (next, { changed }) =>
					changed && next && !/^[^\s@]+@[^\s@]+$/.test(next) ? t('edit.errors.email') : undefined
			};
		return {
			...base,
			kind: 'text',
			attributes: part === 'phone' ? { ...attributes, inputmode: 'tel' } : attributes
		};
	}

	function edit() {
		const fields = patientFields(doc.patient!);
		const hadName = fields.some((f) => ['given', 'family', 'name'].includes(f.part) && !!f.value);
		draft = createRecordDraft(
			fields.map((field) => recordField(field, hadName)),
			Object.fromEntries(fields.map((f) => [f.key, f.value]))
		);
	}

	const close = () => (draft = undefined);
</script>

{#if viewer.doc === doc}
	<div class="edit-patient">
		<Button id={BUTTON_ID} onclick={edit}>{t('edit.button')}</Button>
		<p class="edit-patient-notice" role="status">{doc.edited ? t('edit.edited') : ''}</p>
	</div>
	<RecordEditorDialog
		open={!!draft}
		heading={t('edit.button')}
		closeLabel={t('edit.close')}
		onrequestclose={close}
		returnFocus={() => document.getElementById(BUTTON_ID)}
	>
		{#if draft}
			<p class="edit-patient-note">{t('edit.note')}</p>
			<RecordEditor
				{draft}
				label={t('edit.button')}
				confirmLabel={t('edit.done')}
				cancelLabel={t('edit.cancel')}
				onconfirm={({ patch }) => {
					close();
					viewer.editPatient(patch);
				}}
				oncancel={close}
			/>
		{/if}
	</RecordEditorDialog>
{/if}
