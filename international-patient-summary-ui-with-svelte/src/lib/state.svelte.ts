// The loaded document lives only here, in memory (spec §5): never in the URL,
// localStorage, IndexedDB or cookies, and never sent anywhere.
import { buildDocument, DocumentError } from './fhir/composition.ts';
import { recordDecimals } from './fhir/decimals.ts';
import type { LoadResult } from './fhir/load.ts';
import { LoadError } from './fhir/parse.ts';
import type { Edited } from './fhir/edit.ts';
import { editEntry, type EditableEntry, type EntryPatch } from './fhir/entry-edit.ts';
import { editPatient, type PatientPatch } from './fhir/patient-edit.ts';
import type { IpsDocument } from './fhir/types.ts';

/** A problem to show in the ErrorSummary, as an i18n key and its values. */
export interface ViewerError {
	key: string;
	values?: Record<string, string | number>;
	line?: number;
	column?: number;
	detail?: string;
}

class ViewerState {
	doc = $state.raw<IpsDocument | undefined>(undefined);
	loaded = $state.raw<LoadResult | undefined>(undefined);
	errors = $state.raw<ViewerError[]>([]);
	/** Reveal code systems and codes beside each value (F-VIEW-7). */
	showCodes = $state(false);
	#pending = $state.raw<AbortController>();

	get busy(): boolean {
		return this.#pending !== undefined;
	}

	/** Only the current Home import may publish a document or an error. */
	async load(read: (signal: AbortSignal) => LoadResult | Promise<LoadResult>): Promise<void> {
		this.cancelLoad();
		const request = new AbortController();
		this.#pending = request;
		let result: LoadResult;
		try {
			result = await read(request.signal);
		} catch (error) {
			if (!request.signal.aborted) this.fail(error);
			return;
		} finally {
			if (this.#pending === request) this.#pending = undefined;
		}
		if (!request.signal.aborted) this.open(result);
	}

	cancelLoad(): void {
		this.#pending?.abort();
		this.#pending = undefined;
	}

	/** Build and show a parsed document, or record why it cannot be shown. */
	open(result: LoadResult): boolean {
		this.cancelLoad();
		try {
			// Before anything is formatted: the digits parsing a number would drop.
			if (result.rawJson) recordDecimals(result.data, result.rawJson);
			const doc = buildDocument(result.data);
			this.doc = doc;
			this.loaded = result;
			this.errors = [];
			return true;
		} catch (error) {
			this.fail(error);
			return false;
		}
	}

	/** Show a copy of the open document with these patient details (spec §6.11). */
	editPatient(patch: PatientPatch): void {
		if (!this.loaded || Object.keys(patch).length === 0) return;
		this.#showEdited(editPatient(this.loaded.data, this.loaded.rawJson, patch));
	}

	/** Show a copy of the open document with this entry changed (spec §6.12). */
	editEntry(
		resource: EditableEntry,
		patch: EntryPatch,
		note: { text: string; locale: string }
	): void {
		if (!this.doc || !this.loaded || Object.keys(patch).length === 0) return;
		this.#showEdited(editEntry(this.doc, this.loaded.rawJson, resource, patch, note));
	}

	#showEdited(edited: Edited): void {
		this.doc = { ...buildDocument(edited.data), edited: true };
		this.loaded = { ...this.loaded!, ...edited, edited: true };
	}

	fail(error: unknown): void {
		this.clear();
		if (error instanceof DocumentError)
			this.errors = error.checks.map((c) => ({ key: `checks.${c.key}`, values: c.values }));
		else if (error instanceof LoadError)
			this.errors = [
				{
					key: `load.errors.${error.key}`,
					values: error.values,
					line: error.line,
					column: error.column,
					detail: error.message !== error.key ? error.message : undefined
				}
			];
		else
			this.errors = [
				{
					key: 'load.errors.notJsonOrYaml',
					detail: error instanceof Error ? error.message : String(error)
				}
			];
	}

	clear(): void {
		this.cancelLoad();
		this.doc = undefined;
		this.loaded = undefined;
		this.errors = [];
	}
}

export const viewer = new ViewerState();
