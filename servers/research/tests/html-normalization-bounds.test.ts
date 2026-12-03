import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { stripHtmlTags } from "../src/collection.js";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const collectionModule = import.meta.resolve("../src/collection.js");

function boundedNormalization(expression: string, expected: string) {
	// An in-process timeout cannot interrupt a regular expression blocking JavaScript.
	const program = `
		import { stripHtmlTags } from ${JSON.stringify(collectionModule)};
		const input = ${expression};
		if (Buffer.byteLength(input) > 1048576) throw new Error('fixture exceeds supported markup budget');
		console.log(JSON.stringify({ text: stripHtmlTags(input) }));
	`;
	const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", program], {
		cwd: packageRoot,
		encoding: "utf8",
		timeout: 5000,
		killSignal: "SIGKILL",
		maxBuffer: 65536,
	});
	assert.equal(
		result.status,
		0,
		`normalization must finish: ${result.error?.message ?? result.signal ?? result.stderr.slice(-500)}`,
	);
	assert.equal(JSON.parse(result.stdout).text, expected);
}

const malformed = [
	["unterminated comments", "<!--", 250000],
	["unterminated CDATA", "<![CDATA[", 110000],
	["unterminated processing instructions", "<?", 500000],
	["unterminated declarations", "<!doctype", 110000],
	["unterminated script closing tags", "</script", 125000],
	["unterminated style closing tags", "</style", 140000],
	["stray opening brackets", "<", 1000000],
] as const;

for (const [label, marker, count] of malformed) {
	test(`size-permitted ${label} cannot monopolize the collector`, () => {
		boundedNormalization(`${JSON.stringify("<p>Visible</p>")} + ${JSON.stringify(marker)}.repeat(${count})`, "Visible");
	});
}

test("an unterminated quoted tag cannot expose its attributes as source text", () => {
	boundedNormalization(`'<p>Visible</p><p ' + ' on0="'.repeat(160000)`, "Visible");
});

test("deeply nested excluded containers finish without recursion or leaked content", () => {
	boundedNormalization(`'<p>Visible</p>' + '<form>'.repeat(20000) + 'Hidden' + '</form>'.repeat(20000)`, "Visible");
});

test("many unrelated raw-text closing candidates cannot cause repeated tail scans", () => {
	boundedNormalization(
		`'<p>Visible</p><script>' + '</notscript'.repeat(80000) + '</script><p>Tail</p>'`,
		"Visible Tail",
	);
});

test("quoted markup, raw-text comparisons and nested hidden blocks preserve useful text", () => {
	assert.equal(stripHtmlTags("<p title=\"a > b\">Visible</p><span data-note='x > y'>Tail</span>"), "Visible Tail");
	assert.equal(stripHtmlTags('<script>if (a < b) { value = "<p>"; }</script><p>Visible</p>'), "Visible");
	assert.equal(stripHtmlTags('<style>.x::before { content: "<div>"; }</style><p>Visible</p>'), "Visible");
	assert.equal(stripHtmlTags("<form>hidden<form>nested</form>hidden</form><p>Visible</p>"), "Visible");
	assert.equal(stripHtmlTags("<textarea><b>hidden</b></textarea><button>hidden</button><p>Visible</p>"), "Visible");
	assert.equal(stripHtmlTags('<embed src="movie"><input value="hidden"><br><p>Visible</p>'), "Visible");
});

test("unterminated excluded blocks and declarations omit their incomplete tail", () => {
	for (const tail of [
		"<!--hidden",
		"<![CDATA[hidden",
		"<?hidden",
		'<!doctype "hidden',
		"<script>hidden",
		"<style>hidden",
		"<form>hidden",
		'<p title="hidden',
	]) {
		assert.equal(stripHtmlTags(`<p>Visible</p>${tail}`), "Visible");
	}
	assert.equal(stripHtmlTags("<script/>hidden<p>still script data</p>"), "");
});

test("safe entities and Unicode remain text without reconstructing executable markup", () => {
	assert.equal(
		stripHtmlTags("<p>油 🛢️ &amp; Beta &quot;quote&quot; &#39;a&#x27; &#x2F; &nbsp;end</p>"),
		"油 🛢️ & Beta \"quote\" 'a' / end",
	);
	assert.equal(
		stripHtmlTags("&amp;lt;script&amp;gt; &lt;script&gt; &#x3c;script&#x3e;"),
		"&lt;script&gt; &lt;script&gt; &#x3c;script&#x3e;",
	);
	assert.equal(stripHtmlTags("javajavascript:script: JAVASCRIPT: vbscript: data:"), "");
	assert.equal(stripHtmlTags(""), "");
});
