import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { locale, waitLocale } from '@sveltia/i18n';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import SaveToService from './SaveToService.svelte';
import { setupI18n } from '../i18n.ts';
import { remote } from '../remote.svelte.ts';
import { viewer } from '../state.svelte.ts';
import { exampleDoc } from '../test-helpers.ts';

beforeAll(async () => {
	setupI18n();
	await locale.set('en-US');
	await waitLocale();
});

beforeEach(() => {
	viewer.clear();
	remote.signOut();
	remote.saveResult = undefined;
});

afterEach(() => {
	vi.restoreAllMocks();
	viewer.clear();
	remote.signOut();
	remote.saveResult = undefined;
});

function loadAs(kind: 'file' | 'text' | 'service' | 'tour') {
	const doc = exampleDoc('bundle-minimal');
	const loaded = {
		data: doc.bundle,
		format: 'json' as const,
		source: { kind, name: kind === 'file' ? 'summary.json' : undefined }
	};
	viewer.open(loaded);
	return loaded;
}

describe('SaveToService', () => {
	it('is hidden when signed out or when the document came from the service or tour', () => {
		loadAs('file');
		const { unmount } = render(SaveToService);
		expect(screen.queryByRole('button', { name: 'Save to service' })).toBeNull();
		unmount();

		vi.spyOn(remote, 'signedIn', 'get').mockReturnValue(true);
		loadAs('service');
		const r2 = render(SaveToService);
		expect(screen.queryByRole('button', { name: 'Save to service' })).toBeNull();
		r2.unmount();

		loadAs('tour');
		render(SaveToService);
		expect(screen.queryByRole('button', { name: 'Save to service' })).toBeNull();
	});

	it('saves a local document, disables after saving, and shows errors for the open document only', async () => {
		const user = userEvent.setup();
		const loaded = loadAs('file');
		vi.spyOn(remote, 'signedIn', 'get').mockReturnValue(true);
		const saveSpy = vi.spyOn(remote, 'save').mockImplementation(async (doc) => {
			remote.saveResult = { for: new WeakRef(doc), id: 'saved-1' };
		});

		const { rerender } = render(SaveToService);
		const button = screen.getByRole('button', { name: 'Save to service' }) as HTMLButtonElement;
		expect(button.disabled).toBe(false);

		await user.click(button);
		expect(saveSpy).toHaveBeenCalledWith(loaded);
		expect(button.disabled).toBe(true);
		expect(screen.getByRole('status').textContent).toContain('Saved');

		// A save failure for the current document renders an alert.
		remote.saveResult = { for: new WeakRef(loaded), error: 'forbidden' };
		await rerender({});
		expect(screen.getByRole('alert').textContent).toBeTruthy();

		// A saveResult belonging to a previous document is ignored once another opens.
		loadAs('text');
		await rerender({});
		expect(screen.queryByRole('alert')).toBeNull();
		expect(screen.getByRole('status').textContent?.trim()).toBe('');
	});

	it('keeps the save confirmation or expiry error when the session expires on save', () => {
		const savedDoc = loadAs('file');
		remote.saveResult = { for: new WeakRef(savedDoc), id: 'saved-2' };
		const { unmount } = render(SaveToService);
		expect(screen.queryByRole('button', { name: 'Save to service' })).toBeNull();
		expect(screen.getByRole('status').textContent).toContain('Saved');
		unmount();

		remote.saveResult = { for: new WeakRef(savedDoc), error: 'expired' };
		render(SaveToService);
		expect(screen.queryByRole('button', { name: 'Save to service' })).toBeNull();
		expect(screen.getByRole('alert').textContent).toBeTruthy();
	});
});
