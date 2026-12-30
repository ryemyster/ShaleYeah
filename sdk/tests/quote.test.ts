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

test("a line break that somebody writes as a space changes no word, and the source's own words are kept", () => {
	const text = "Élodie's note\nAcme reported  12 active rigs.\r\nThe count is of the day.";
	const found = locateQuote(text, { quote: "Acme reported 12 active rigs. The count" }, refuse);
	assert.equal(found.quote, "Acme reported  12 active rigs.\r\nThe count", "exactly as the source has it");
	assert.equal(Buffer.from(text).subarray(found.startByte, found.endByte).toString(), found.quote);
	assert.equal(found.sha256, createHash("sha256").update(found.quote).digest("hex"));
	assert.equal(locateQuote(text, { quote: " Acme reported\n12 " }, refuse).quote, "Acme reported  12");
});

test("only white space may differ: another word, mark or letter is no quote", () => {
	const text = "Acme reported 12 active rigs.\nThe count is of the day.";
	for (const quote of [
		"Acme reported 14 active rigs.",
		"acme reported 12",
		"Acme reported 12, active",
		"Acmereported 12",
		"   ",
	])
		assert.throws(() => locateQuote(text, { quote }, refuse), { code: "quote_unavailable" }, quote);
	assert.throws(() => locateQuote("a.c", { quote: "abc" }, refuse), { code: "quote_unavailable" }, "no pattern");
});

test("words that appear twice with other white space still need their number", () => {
	const text = "one\ntwo, one  two";
	assert.throws(() => locateQuote(text, { quote: "one two" }, refuse), { code: "ambiguous_quote" });
	assert.equal(locateQuote(text, { quote: "one two", occurrence: 1 }, refuse).quote, "one  two");
	assert.throws(() => locateQuote(text, { quote: "one two", occurrence: 2 }, refuse), { code: "quote_unavailable" });
});
