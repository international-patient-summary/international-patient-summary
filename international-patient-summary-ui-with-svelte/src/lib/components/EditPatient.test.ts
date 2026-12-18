// "Edit patient details" (spec §6.11), over the viewer's open document.
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { locale, waitLocale } from '@sveltia/i18n';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Bundle } from 'fhir/r4';
import EditPatient from './EditPatient.svelte';
import SaveToService from './SaveToService.svelte';
import { loadText } from '../fhir/load.ts';
import { setupI18n } from '../i18n.ts';
import { remote } from '../remote.svelte.ts';
import { viewer } from '../state.svelte.ts';
import { exampleDoc, exampleText } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
	// jsdom has no modal dialogs.
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
	};
});

beforeEach(() => viewer.clear());
afterEach(() => {
	vi.restoreAllMocks();
	viewer.clear();
});

const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name });

async function open(change: (patient: Record<string, unknown>) => void = () => {}) {
	const data = JSON.parse(exampleText('bundle-minimal')) as Bundle;
	change(
		data.entry!.find((e) => e.resource?.resourceType === 'Patient')!.resource as unknown as Record<
			string,
			unknown
		>
	);
	viewer.open(loadText(JSON.stringify(data)));
	const user = userEvent.setup();
	const view = render(EditPatient, { doc: viewer.doc! });
	await user.click(button('Edit patient details'));
	return { user, view };
}

async function fill(user: ReturnType<typeof userEvent.setup>, name: string, value: string) {
	await user.clear(input(name));
	if (value) await user.type(input(name), value);
}

it('shows the edited details, marked as edited, and keeps where the document came from', async () => {
	const { user, view } = await open();
	const source = viewer.loaded!.source;
	expect(input('Given names').value).toBe('Martha');
	expect(input('Phone').getAttribute('autocomplete')).toBe('off');
	await fill(user, 'Given names', 'Maria');
	await fill(user, 'Date of birth', '1973-06');
	await user.selectOptions(screen.getByRole('combobox', { name: 'Gender' }), 'Other');
	await fill(user, 'Email', 'maria@example.org');
	await user.click(button('Done'));

	expect(viewer.doc!.patient).toMatchObject({
		name: [{ given: ['Maria'], family: 'DeLarosa' }],
		birthDate: '1973-06',
		gender: 'other',
		telecom: [{ value: '+31788700800' }, { system: 'email', value: 'maria@example.org' }]
	});
	expect(viewer.doc!.edited).toBe(true);
	expect(viewer.loaded).toMatchObject({ edited: true, format: 'json' });
	expect(viewer.loaded!.source).toBe(source);
	await view.rerender({ doc: viewer.doc! });
	expect(screen.getByRole('status').textContent).toContain('edited here');
	expect(screen.queryByRole('dialog')).toBeNull();
});

it('changes nothing on Cancel, on Close, or when nothing was changed', async () => {
	const { user } = await open();
	const before = viewer.loaded;
	await fill(user, 'Family name', 'Other');
	await user.click(button('Cancel'));
	await user.click(button('Edit patient details'));
	expect(input('Family name').value).toBe('DeLarosa');
	await user.click(button('Close'));
	await user.click(button('Edit patient details'));
	await user.click(button('Done'));
	expect(viewer.loaded).toBe(before);
	expect(viewer.doc!.edited).toBeUndefined();
	viewer.clear();
	viewer.editPatient({ family: 'Nobody' });
	expect(viewer.doc).toBeUndefined();
});

it.each([
	['Date of birth', '', 'Enter a date of birth.'],
	['Date of birth', '2025-02-30', 'Enter a real date'],
	['Date of birth', '9999', 'cannot be in the future'],
	['Email', 'nowhere', 'Enter an email address']
])('refuses %s "%s" and says why', async (name, value, message) => {
	const { user } = await open();
	const before = viewer.loaded;
	await fill(user, name, value);
	await user.click(button('Done'));
	expect(input(name).getAttribute('aria-invalid')).toBe('true');
	const described = input(name).getAttribute('aria-describedby')!.split(' ');
	expect(described.map((id) => document.getElementById(id)?.textContent).join(' ')).toContain(
		message
	);
	expect(viewer.loaded).toBe(before);
});

it('will not remove the only name', async () => {
	const { user } = await open((p) => (p.name = [{ text: 'Sam Rivera' }]));
	await fill(user, 'Name', '');
	await user.click(button('Done'));
	expect(input('Name').getAttribute('aria-invalid')).toBe('true');
});

it('fixes one detail of a patient that has no others, and numbers repeated contacts', async () => {
	const { user } = await open((p) => {
		for (const key of ['name', 'gender', 'birthDate']) delete p[key];
		p.telecom = [
			{ system: 'phone', value: '1' },
			{ system: 'phone', value: '2' },
			{ system: 'fax', value: '3' }
		];
	});
	expect((screen.getByRole('combobox', { name: 'Gender' }) as HTMLSelectElement).value).toBe('');
	const labels = screen
		.getAllByRole('textbox')
		.map((el) => document.querySelector(`label[for="${el.id}"]`)!.textContent);
	expect(labels.map((s) => s.replace(/[\u{2066}-\u{2069}]/gu, ''))).toEqual([
		'Given names',
		'Family name',
		'Date of birth',
		'Phone 1',
		'Phone 2',
		'Other contact',
		'Email'
	]);
	await fill(user, 'Other contact', '4');
	await user.click(button('Done'));
	expect(viewer.doc!.patient!.telecom![2]).toEqual({ system: 'fax', value: '4' });
});

it('returns focus to the button even when it did not have it', async () => {
	const { user } = await open();
	await user.click(button('Close'));
	const edit = button('Edit patient details');
	edit.blur();
	edit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
	await screen.findByRole('dialog');
	await user.click(button('Close'));
	expect(document.activeElement).toBe(edit);
});

it('is offered only for the document the viewer has open', () => {
	render(EditPatient, { doc: exampleDoc('bundle-minimal') });
	expect(screen.queryByRole('button')).toBeNull();
});

it('offers to save a copy of an edited document that came from the service', async () => {
	viewer.open({ ...loadText(exampleText('bundle-minimal')), source: { kind: 'service' } });
	vi.spyOn(remote, 'signedIn', 'get').mockReturnValue(true);
	const save = vi.spyOn(remote, 'save').mockResolvedValue();
	viewer.editPatient({ family: 'Stone' });
	render(SaveToService);
	await userEvent.setup().click(button('Save a copy to the service'));
	expect(save).toHaveBeenCalledWith(viewer.loaded);
});
