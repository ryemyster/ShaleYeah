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

export function stripHtmlTags(html: string): string {
	let result = html;

	// Repeat a regex until no more matches (stable loop for CodeQL)
	const removeAll = (s: string, re: RegExp): string => {
		let prev: string;
		do {
			prev = s;
			s = s.replace(re, "");
		} while (s !== prev);
		return s;
	};

	// 1) Remove comments, CDATA, processing instructions, DOCTYPE
	result = removeAll(result, /<!--[\s\S]*?-->/g);
	result = removeAll(result, /<!\[CDATA\[[\s\S]*?\]\]>/g);
	result = removeAll(result, /<\?[\s\S]*?\?>/g);
	result = removeAll(result, /<!DOCTYPE[\s\S]*?>/gi);

	// 2) Kill script/style blocks (comprehensive malformed tag handling)
	// Handle all possible malformed closing tags including </script\t\n bar>
	result = removeAll(result, /<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script[^>]*>/gi);
	result = removeAll(result, /<\s*style\b[^>]*>[\s\S]*?<\s*\/\s*style[^>]*>/gi);
	// Also remove any remaining script/style opening tags without proper closing
	result = removeAll(result, /<\s*script\b[^>]*>/gi);
	result = removeAll(result, /<\s*style\b[^>]*>/gi);

	// 3) Remove high-risk paired tags
	const paired = ["iframe", "object", "embed", "applet", "form", "textarea", "button", "select"];
	for (const tag of paired) {
		const re = new RegExp(`<\\s*${tag}\\b[\\s\\S]*?<\\s*\\/\\s*${tag}\\s*>`, "gi");
		result = removeAll(result, re);
	}

	// 4) Remove risky single/self-closing tags AND all remaining tags
	const singles = ["input", "meta", "link", "base", "source", "track"];
	for (const tag of [...paired, ...singles]) {
		const re = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, "gi");
		result = removeAll(result, re);
	}

	// 4b) Extract text content from safe tags, then remove ALL tags
	const safeTextTags = [
		"div",
		"span",
		"p",
		"a",
		"h1",
		"h2",
		"h3",
		"h4",
		"h5",
		"h6",
		"ul",
		"ol",
		"li",
		"b",
		"i",
		"strong",
		"em",
	];
	for (const tag of safeTextTags) {
		// Extract text content from paired tags before removal
		const pairedRe = new RegExp(`<\\s*${tag}\\b[^>]*>([\\s\\S]*?)<\\s*\\/\\s*${tag}\\s*>`, "gi");
		result = result.replace(pairedRe, "$1 ");
	}

	// Remove dangerous self-closing tags completely
	const dangerousSingleTags = ["img", "input", "meta", "link", "base", "source", "track"];
	for (const tag of dangerousSingleTags) {
		const singleRe = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, "gi");
		result = removeAll(result, singleRe);
	}

	// 5) Nuke ALL dangerous URL schemes and inline JS vectors (CodeQL-hardened)
	// Use removeAll pattern to prevent multi-character reintroduction vulnerabilities
	result = removeAll(result, /(?:javascript|data|vbscript):/gi);
	result = removeAll(result, /\son\w+\s*=\s*(['"])[\s\S]*?\1/gi);
	result = removeAll(result, /\son\w+\s*=\s*[^\s'">]+/gi);

	// 6) Remove any remaining tags comprehensively, then single-char strip
	result = removeAll(result, /<[\s\S]*?>/g); // Any tag with any content including newlines
	result = removeAll(result, /<[^>]*>/g); // Standard tag removal
	result = result.replace(/[<>]/g, ""); // Final cleanup of stray brackets

	// 7) Decode safe entities (do NOT decode &lt; or &gt;)
	result = result
		.replace(/&nbsp;/g, " ")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&#x27;/g, "'")
		.replace(/&#x2F;/g, "/")
		.replace(/&amp;/g, "&"); // last

	// 8) Normalize whitespace
	return result
		.replace(/[\r\n\t\f\v]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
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
