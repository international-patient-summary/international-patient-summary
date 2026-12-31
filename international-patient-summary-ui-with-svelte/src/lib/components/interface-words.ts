// Lily takes an item's status words as strings, so their spans would inherit the
// document's language from the list. This marks them with the interface's (spec §4.3).
import type { Attachment } from 'svelte/attachments';

const PARTS = [
	'severity',
	'criticality',
	'clinical-status',
	'verification-status',
	'type',
	'category',
	'status'
];

/**
 * For a Lily record list item or ObservationView. `documentWords` names the parts
 * that hold the document's own words, which keep its language.
 */
export function interfaceWords(locale: string, documentWords: string[] = []): Attachment<Element> {
	return (item) => {
		for (const part of PARTS) {
			if (documentWords.includes(part)) continue;
			const spans = item.querySelectorAll(
				`:scope > [class$="record-list-item-${part}"], :scope > .observation-view-${part}`
			);
			for (const span of spans) span.setAttribute('lang', locale);
		}
	};
}
