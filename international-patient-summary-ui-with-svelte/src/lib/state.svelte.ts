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

/** Why a document could not be read or shown, for the ErrorSummary. */
function errorsOf(error: unknown): ViewerError[] {
	if (error instanceof DocumentError)
		return error.checks.map((c) => ({ key: `checks.${c.key}`, values: c.values }));
	if (error instanceof LoadError)
		return [
			{
				key: `load.errors.${error.key}`,
				values: error.values,
				line: error.line,
				column: error.column,
				// A parser's message quotes the document; only the browser's own words are shown.
				detail:
					error.key === 'urlNetwork' && error.message !== error.key ? error.message : undefined
			}
		];
	// A fault in reading, not in the JSON or YAML; its message could quote the document.
	return [{ key: 'load.errors.unreadable' }];
}

class ViewerState {
	doc = $state.raw<IpsDocument | undefined>(undefined);
	loaded = $state.raw<LoadResult | undefined>(undefined);
	errors = $state.raw<ViewerError[]>([]);
	/** Reveal code systems and codes beside each value (F-VIEW-7). */
	showCodes = $state(false);
	#pending = $state.raw<AbortController>();
	/** Bumped by every load, open, edit and close, so a late answer can tell. */
	#turn = 0;

	get busy(): boolean {
		return this.#pending !== undefined;
	}

	/** Only the current Home import may publish a document or an error. */
	async load(read: (signal: AbortSignal) => LoadResult | Promise<LoadResult>): Promise<void> {
		this.claim();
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

	/**
	 * Take the next turn to show a document. A later load, open, edit or close
	 * ends it, and its answer is then too late to show (`isCurrent`).
	 */
	claim(): number {
		this.cancelLoad();
		return ++this.#turn;
	}

	isCurrent(turn: number): boolean {
		return turn === this.#turn;
	}

	cancelLoad(): void {
		this.#pending?.abort();
		this.#pending = undefined;
	}

	/** Build and show a parsed document, or record why it cannot be shown. */
	open(result: LoadResult): boolean {
		const errors = this.replace(result);
		if (errors.length === 0) return true;
		this.clear();
		this.errors = errors;
		return false;
	}

	/**
	 * Show a parsed document in place of the open one, or answer why it cannot
	 * be shown and leave the open one, with its edits, as it is.
	 */
	replace(result: LoadResult): ViewerError[] {
		this.claim();
		try {
			// Before anything is formatted: the digits parsing a number would drop.
			if (result.rawJson) recordDecimals(result.data, result.rawJson);
			const doc = buildDocument(result.data);
			this.doc = doc;
			// A cleaned display copy must never stand in for a YAML source during export.
			this.loaded =
				doc.bundle !== result.data && result.rawJson === undefined
					? { ...result, rawJson: JSON.stringify(result.data) }
					: result;
			this.errors = [];
			return [];
		} catch (error) {
			return errorsOf(error);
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
		this.claim();
		this.doc = { ...buildDocument(edited.data), edited: true };
		this.loaded = { ...this.loaded!, ...edited, edited: true };
	}

	fail(error: unknown): void {
		this.clear();
		this.errors = errorsOf(error);
	}

	clear(): void {
		this.claim();
		this.doc = undefined;
		this.loaded = undefined;
		this.errors = [];
	}
}

export const viewer = new ViewerState();
