import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";
import { afterEach, mock, test } from "node:test";
import { gatherWebIntelligence, performMarketResearch } from "../src/tools/market-research.js";
import { fetchUrl, stripHtmlTags } from "../src/tools/web-fetch.js";

afterEach(() => {
	mock.restoreAll();
	syncBuiltinESMExports();
});

function transport(
	options: { body?: string; contentType?: string; status?: number; mode?: "error" | "timeout" | "response-error" } = {},
) {
	const calls: string[] = [];
	const get = ((...args: unknown[]) => {
		calls.push(String(args[0]));
		const callback = args[args.length - 1] as (response: Readable) => void;
		const request = Object.assign(new EventEmitter(), { destroy: () => request });
		queueMicrotask(() => {
			if (options.mode === "error") {
				request.emit("error", new Error("private transport information"));
				return;
			}
			if (options.mode === "timeout") {
				request.emit("timeout");
				return;
			}
			const response = Object.assign(Readable.from([options.body ?? "Acme reported 12 rigs."]), {
				headers: {
					"content-type": options.contentType ?? "text/plain; charset=utf-8",
					"last-modified": "Sat, 28 Nov 2026 00:00:00 GMT",
				},
				statusCode: options.status ?? 200,
			});
			callback(response);
			if (options.mode === "response-error") response.destroy(new Error("private response information"));
		});
		return request;
	}) as unknown as typeof https.get;
	mock.method(https, "get", get);
	mock.method(http, "get", get as typeof http.get);
	syncBuiltinESMExports();
	return calls;
}

test("HTML normalization preserves source text while removing executable markup", () => {
	const html = `<!DOCTYPE html><!-- comment --><script>secret()</script><style>.hide{}</style>
		<iframe>hidden</iframe><form>hidden</form><img src="x"><p>Acme &amp; Beta</p><p>&quot;reported&quot; &nbsp;12 rigs.</p>`;
	assert.equal(stripHtmlTags(html), 'Acme & Beta "reported" 12 rigs.');
	assert.equal(stripHtmlTags('<SCRIPT>x</SCRIPT><p onclick="bad()">Safe</p> javascript: vbscript: data:'), "Safe");
	assert.ok(!stripHtmlTags("&lt;script&gt;stay encoded&lt;/script&gt;").includes("<script>"));
});

test("transport gives a real retrieval timestamp without treating Last-Modified as publication", async () => {
	const calls = transport(),
		before = Date.now();
	const result = await fetchUrl("https://example.org/report");
	assert.deepEqual(calls, ["https://example.org/report"]);
	assert.equal(result.text, "Acme reported 12 rigs.");
	assert.equal(result.status, 200);
	assert.ok(Date.parse(result.retrievedAt ?? "") >= before);
	assert.equal(result.publishedAt, undefined);
});

test("HTTP HTML and long permitted plain text are kept as bounded normalized evidence", async () => {
	transport({ contentType: "text/html", body: "<h1>Acme</h1><p>Reported 12 rigs.</p>" });
	assert.equal((await fetchUrl("http://example.org/report")).text, "Acme Reported 12 rigs.");
	mock.restoreAll();
	syncBuiltinESMExports();
	const text = `${"x".repeat(12000)}Acme reported 12 rigs.`;
	transport({ body: text });
	assert.equal((await fetchUrl("https://example.org/report")).text, text);
});

test("HTML markup has a separate bounded budget from the normalized evidence text", async () => {
	transport({ contentType: "text/html", body: `<!--${"markup".repeat(20000)}--><p>Acme reported 12 rigs.</p>` });
	const result = await fetchUrl("https://example.org/report");
	assert.equal(result.text, "Acme reported 12 rigs.");
	assert.equal(result.error, undefined);
});

test("oversized and failed transport cannot become a truncated source or expose private errors", async () => {
	for (const options of [
		{ body: "x".repeat(65537) },
		{ body: "x".repeat(1048577) },
		{ mode: "error" as const },
		{ mode: "timeout" as const },
		{ mode: "response-error" as const },
	]) {
		transport(options);
		const result = await fetchUrl("https://example.org/report");
		assert.equal(result.text, "");
		assert.ok(result.error);
		assert.ok(!JSON.stringify(result).includes("private"));
		mock.restoreAll();
		syncBuiltinESMExports();
	}
});

test("explicit empty sources do not trigger hidden default requests", async () => {
	const calls = transport();
	assert.deepEqual(await gatherWebIntelligence("Rig activity", []), []);
	assert.deepEqual(calls, []);
});

test("default collector and citation interpreter work together without live network or keys", async () => {
	const calls = transport();
	const result = await performMarketResearch(
		{ topic: "Rig activity", sources: ["https://example.org/report"] },
		{
			invokeLLM: async () =>
				JSON.stringify({ findings: [{ sourceUrl: "https://example.org/report", quote: "Acme reported 12 rigs." }] }),
		},
	);
	assert.equal(calls.length, 1);
	assert.deepEqual(result.keyFindings, ["Acme reported 12 rigs."]);
	assert.equal(result.status, "partial");
	assert.ok(result.coverageGaps.some((gap) => gap.code === "publication_date_unknown"));
});
