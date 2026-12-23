// Load an IPS from a file, pasted text, or a safe web URL (spec §6.1).
// Every path ends in parseText, so size limits and format rules are shared.
import { LoadError, MAX_INPUT_BYTES, parseText, type ParseResult } from './parse.ts';

export interface LoadResult extends ParseResult {
	/** Where it came from, for display only: a filename, "pasted text", or the URL. */
	source: { kind: 'file' | 'text' | 'url' | 'example' | 'service' | 'tour'; name?: string };
	/** It was edited here since it was loaded (spec §6.11, §6.12). */
	edited?: boolean;
}

/** Load a File chosen by the picker or dropped on the page. */
export async function loadFile(file: File, maxBytes = MAX_INPUT_BYTES): Promise<LoadResult> {
	if (file.size > maxBytes) throw new LoadError('tooLarge', { size: file.size, max: maxBytes });
	// Not `file.text()`, which would replace the letters of a file in another encoding.
	let text: string;
	try {
		text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
	} catch {
		throw new LoadError('notJsonOrYaml');
	}
	return {
		...parseText(text, { filename: file.name, mimeType: file.type }, maxBytes),
		source: { kind: 'file', name: file.name }
	};
}

/** Load pasted text: JSON first, then YAML. */
export function loadText(text: string, maxBytes = MAX_INPUT_BYTES): LoadResult {
	return { ...parseText(text, {}, maxBytes), source: { kind: 'text' } };
}

/** Read the decoded response bytes up to the limit, even without an accurate length header. */
async function readUrlBody(response: Response, maxBytes: number): Promise<string> {
	const reader = response.body?.getReader();
	try {
		if (!response.ok) throw new LoadError('urlStatus', { status: response.status });
		const length = Number(response.headers.get('content-length'));
		if (length > maxBytes) throw new LoadError('tooLarge', { size: length, max: maxBytes });
		if (!reader) return '';

		const decoder = new TextDecoder('utf-8', { fatal: true });
		let size = 0;
		let text = '';
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				try {
					return text + decoder.decode();
				} catch {
					throw new LoadError('notJsonOrYaml');
				}
			}
			size += value.byteLength;
			if (size > maxBytes) throw new LoadError('tooLarge', { size, max: maxBytes });
			try {
				text += decoder.decode(value, { stream: true });
			} catch {
				throw new LoadError('notJsonOrYaml');
			}
		}
	} catch (error) {
		// A broken stream can reject cancellation too. Preserve the original error.
		void reader?.cancel().catch(() => {});
		throw error;
	} finally {
		reader?.releaseLock();
	}
}

/**
 * Fetch a URL in the browser and parse it. HTTPS is always allowed; a caller
 * may opt into plain HTTP only for a literal loopback host during development.
 * CORS and network failures become a plain-language error.
 */
export async function loadUrl(
	input: string,
	fetchImpl: typeof fetch = fetch,
	maxBytes = MAX_INPUT_BYTES,
	allowHttpLoopback = false,
	signal?: AbortSignal
): Promise<LoadResult> {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		throw new LoadError('urlInvalid');
	}
	const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	if (url.protocol !== 'https:' && !(allowHttpLoopback && url.protocol === 'http:' && loopback)) {
		throw new LoadError('urlNotHttps');
	}

	let response: Response;
	let text: string;
	try {
		response = await fetchImpl(url.href, {
			headers: { accept: 'application/fhir+json, application/json, application/yaml;q=0.9' },
			cache: 'no-store',
			signal,
			credentials: 'omit',
			referrerPolicy: 'no-referrer'
		});
		text = await readUrlBody(response, maxBytes);
	} catch (error) {
		if (error instanceof LoadError) throw error;
		throw new LoadError(
			'urlNetwork',
			{ host: url.host },
			undefined,
			error instanceof Error ? error.message : undefined
		);
	}
	return {
		...parseText(
			text,
			{
				filename: url.pathname,
				mimeType: response.headers.get('content-type') ?? undefined
			},
			maxBytes
		),
		source: { kind: 'url', name: url.href }
	};
}

/** Load one of the bundled example fixtures from the app's own origin. */
export async function loadExample(
	href: string,
	name: string,
	fetchImpl: typeof fetch = fetch,
	signal?: AbortSignal
): Promise<LoadResult> {
	let response: Response;
	let text: string;
	try {
		response = await fetchImpl(href, { signal });
		if (!response.ok) throw new LoadError('urlStatus', { status: response.status });
		text = await response.text();
	} catch (error) {
		if (error instanceof LoadError) throw error;
		throw new LoadError(
			'urlNetwork',
			{ host: typeof location !== 'undefined' ? location.host : '' },
			undefined,
			error instanceof Error ? error.message : undefined
		);
	}
	return { ...parseText(text, { filename: href }), source: { kind: 'example', name } };
}
