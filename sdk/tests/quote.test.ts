import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { locateQuote } from "../src/quote.js";

const refuse = (code: string) => Object.assign(new Error(code), { code });

test("a quote is found by its UTF-8 bytes, with its hash", () => {
	const found = locateQuote("Élodie 🛢 LLC owns 1/2", { quote: "🛢 LLC" }, refuse);
	const sha256 = createHash("sha256").update("🛢 LLC").digest("hex");
	assert.deepEqual(found, { startByte: 8, endByte: 16, quote: "🛢 LLC", sha256 });
});

test("words that appear twice need the number of the one that is meant", () => {
	const text = "one share, one share";
	assert.throws(() => locateQuote(text, { quote: "one" }, refuse), { code: "ambiguous_quote" });
	assert.equal(locateQuote(text, { quote: "one", occurrence: 1 }, refuse).startByte, 11);
	assert.throws(() => locateQuote(text, { quote: "one", occurrence: 2 }, refuse), { code: "quote_unavailable" });
});

test("words that are not there, and broken characters, are refused", () => {
	assert.throws(() => locateQuote("a lease", { quote: "a deed" }, refuse), { code: "quote_unavailable" });
	assert.throws(() => locateQuote("a lease", { quote: "\ud800" }, refuse), { code: "invalid_quote" });
});

test("a source with half a character is refused, because its replacement would look like a quote", () => {
	const broken = "a lease \ud800";
	assert.throws(() => locateQuote(broken, { quote: "\ufffd" }, refuse), { code: "invalid_source_text" });
	assert.throws(() => locateQuote(broken, { quote: "a lease" }, refuse), { code: "invalid_source_text" });
	assert.equal(locateQuote("a lease \ufffd", { quote: "\ufffd" }, refuse).startByte, 8);
});
