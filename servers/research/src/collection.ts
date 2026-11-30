#!/usr/bin/env node
/**
 * Host-selected URL capture and HTML normalization; not a model-visible tool.
 * Usage: node dist/collection.js <url>
 */

import * as http from "node:http";
import * as https from "node:https";
import { fileURLToPath } from "node:url";

export interface FetchResult {
	url: string;
	text: string;
	status?: number;
	error?: string;
	publishedAt?: string | null;
	retrievedAt?: string | null;
}

/** URL syntax validation; source permission and network policy remain host responsibilities. */
export function validSourceUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			value.length <= 2048 &&
			["http:", "https:"].includes(url.protocol) &&
			!!url.hostname &&
			!url.username &&
			!url.password &&
			!url.hash &&
			!/[\u0000-\u0020\u007f]/.test(value) &&
			![...url.searchParams.keys()].some((key) =>
				/^(api[-_]?key|token|access_token|password|secret|authorization)$/i.test(key),
			)
		);
	} catch {
		return false;
	}
}

const excludedContainers = new Set([
	"script",
	"style",
	"iframe",
	"object",
	"applet",
	"form",
	"textarea",
	"button",
	"select",
]);
const rawTextContainers = new Set(["script", "style", "iframe", "textarea"]);
const htmlSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
const asciiLetter = (code: number) => (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
const nameCharacter = (code: number) =>
	asciiLetter(code) || (code >= 48 && code <= 57) || code === 45 || code === 46 || code === 58 || code === 95;

function tagName(html: string, start: number) {
	let cursor = start + 1;
	while (htmlSpace(html.charCodeAt(cursor))) cursor++;
	const closing = html[cursor] === "/";
	if (closing) {
		cursor++;
		while (htmlSpace(html.charCodeAt(cursor))) cursor++;
	}
	if (!asciiLetter(html.charCodeAt(cursor))) return null;
	const first = cursor;
	while (nameCharacter(html.charCodeAt(cursor))) cursor++;
	return { name: html.slice(first, cursor).toLowerCase(), closing, end: cursor };
}

function tagEnd(html: string, start: number) {
	let quote = "";
	for (let cursor = start; cursor < html.length; cursor++) {
		const character = html[cursor];
		if (quote) {
			if (character === quote) quote = "";
		} else if (character === '"' || character === "'") quote = character;
		else if (character === ">") return cursor + 1;
	}
	return -1;
}

function rawTextEnd(html: string, start: number, name: string) {
	let cursor = start;
	while (cursor < html.length) {
		const open = html.indexOf("<", cursor);
		if (open < 0) return -1;
		const candidate = tagName(html, open);
		if (candidate?.closing && candidate.name === name) {
			const next = html[candidate.end];
			if (next === undefined || next === ">" || next === "/" || htmlSpace(html.charCodeAt(candidate.end))) {
				// Scan a tail only after a matching name; unrelated candidates cannot rescan it.
				return tagEnd(html, candidate.end);
			}
		}
		cursor = candidate?.end ?? open + 1;
	}
	return -1;
}

function plainText(value: string) {
	const entities: Record<string, string> = {
		"&nbsp;": " ",
		"&quot;": '"',
		"&#39;": "'",
		"&#x27;": "'",
		"&#x2F;": "/",
		"&amp;": "&",
	};
	const decoded = value.replace(/&(?:nbsp|quot|#39|#x27|#x2F|amp);/g, (entity) => entities[entity] ?? entity);
	const characters: string[] = [];
	const schemes = ["javascript:", "vbscript:", "data:"];
	for (const character of decoded) {
		if (character === "<" || character === ">") continue;
		characters.push(character);
		if (character !== ":") continue;
		for (const scheme of schemes) {
			if (characters.length < scheme.length) continue;
			let matches = true;
			for (let index = 0; index < scheme.length; index++) {
				if (characters[characters.length - scheme.length + index].toLowerCase() !== scheme[index]) {
					matches = false;
					break;
				}
			}
			if (matches) {
				// Each character is pushed and removed at most once, including nested scheme tokens.
				characters.length -= scheme.length;
				break;
			}
		}
	}
	return characters.join("").replace(/\s+/g, " ").trim();
}

/** Forward-only plaintext extraction keeps malformed markup from rescanning an entire suffix. */
export function stripHtmlTags(html: string): string {
	const chunks: string[] = [];
	const excluded: string[] = [];
	let cursor = 0;
	while (cursor < html.length) {
		const container = excluded.at(-1);
		if (container && rawTextContainers.has(container)) {
			// Comparisons and apparent opening tags inside raw text are not markup boundaries.
			const end = rawTextEnd(html, cursor, container);
			if (end < 0) break;
			cursor = end;
			excluded.pop();
			if (!excluded.length) chunks.push(" ");
			continue;
		}
		if (html[cursor] !== "<") {
			const next = html.indexOf("<", cursor);
			const end = next < 0 ? html.length : next;
			if (!excluded.length) chunks.push(html.slice(cursor, end));
			cursor = end;
			continue;
		}
		const delimited = html.startsWith("<!--", cursor)
			? { open: 4, close: "-->" }
			: html.startsWith("<![CDATA[", cursor)
				? { open: 9, close: "]]>" }
				: html.startsWith("<?", cursor)
					? { open: 2, close: "?>" }
					: null;
		if (delimited) {
			const end = html.indexOf(delimited.close, cursor + delimited.open);
			cursor = end < 0 ? html.length : end + delimited.close.length;
			continue;
		}
		if (html.startsWith("<!", cursor)) {
			const end = tagEnd(html, cursor + 2);
			cursor = end < 0 ? html.length : end;
			continue;
		}
		const tag = tagName(html, cursor);
		if (!tag) {
			cursor++;
			continue;
		}
		const end = tagEnd(html, tag.end);
		if (end < 0) break;
		cursor = end;
		if (tag.closing) {
			if (excluded.at(-1) === tag.name) excluded.pop();
		} else if (excludedContainers.has(tag.name)) {
			// These HTML containers do not become void elements merely because the opener ends in /.
			excluded.push(tag.name);
		}
		if (!excluded.length) chunks.push(" ");
	}
	return plainText(chunks.join(""));
}

export function fetchUrl(url: string): Promise<FetchResult> {
	return new Promise((resolve) => {
		if (!validSourceUrl(url)) {
			resolve({ url: "", text: "", error: "invalid_source_url" });
			return;
		}
		const client = url.startsWith("https:") ? https : http;
		let finished = false;
		const finish = (result: FetchResult) => {
			if (!finished) {
				finished = true;
				resolve(result);
			}
		};
		let request: http.ClientRequest;
		try {
			request = client.get(
				url,
				{
					headers: {
						"User-Agent": "SHALE-YEAH-Research-Agent/1.0",
						Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
					},
					timeout: 10000,
				},
				(response) => {
					const chunks: Buffer[] = [];
					let bytes = 0;

					response.on("data", (chunk) => {
						if (finished) return;
						const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
						bytes += buffer.length;
						if (bytes > 1048576) {
							finish({ url, text: "", error: "source_limit" });
							response.destroy();
							request.destroy();
							return;
						}
						chunks.push(buffer);
					});

					response.on("end", () => {
						if (finished) return;
						const buffer = Buffer.concat(chunks),
							data = buffer.toString("utf8");
						if (!Buffer.from(data).equals(buffer)) {
							finish({ url, text: "", error: "invalid_encoding" });
							return;
						}
						const contentType = response.headers["content-type"] ?? "";
						const text = contentType.toLowerCase().includes("text/html") ? stripHtmlTags(data) : data;
						if (Buffer.byteLength(text) > 65536) {
							finish({ url, text: "", error: "source_limit" });
							return;
						}
						finish({
							url,
							text,
							status: response.statusCode,
							retrievedAt: new Date().toISOString(),
						});
					});
					response.on("error", () => finish({ url, text: "", error: "retrieval_failed" }));
				},
			);
		} catch {
			finish({ url, text: "", error: "retrieval_failed" });
			return;
		}

		request.on("error", () => finish({ url, text: "", error: "retrieval_failed" }));

		request.on("timeout", () => {
			finish({ url, text: "", error: "request_timeout" });
			request.destroy();
		});
	});
}

async function main() {
	const url = process.argv[2];

	if (!url) {
		console.error("Usage: node dist/collection.js <url>");
		console.error("Example: node web-fetch.ts https://example.com");
		process.exit(1);
	}

	if (!validSourceUrl(url)) {
		console.error("Invalid or unsupported source URL");
		process.exit(1);
	}

	try {
		const result = await fetchUrl(url);

		console.log(JSON.stringify(result, null, 2));

		if (result.error) {
			process.exit(1);
		}
	} catch (error) {
		console.error(`Unexpected error: ${error}`);
		process.exit(1);
	}
}

const __filename = fileURLToPath(import.meta.url);
const isDirectlyExecuted = process.argv[1] === __filename;

if (isDirectlyExecuted) {
	main();
}
