import assert from "node:assert";
import { test } from "node:test";
import { normalizeIdentifier } from "../src/identifier.js";

// --- normalizeIdentifier ---

test("normalizeIdentifier — lowercases input", () => {
	assert.strictEqual(normalizeIdentifier("Permian Basin"), "permian-basin");
});

test("normalizeIdentifier — replaces punctuation and spaces with hyphens", () => {
	assert.strictEqual(normalizeIdentifier("Permian Basin #1A"), "permian-basin-1a");
});

test("normalizeIdentifier — collapses multiple separators to one hyphen", () => {
	assert.strictEqual(normalizeIdentifier("Permian--Basin  1A"), "permian-basin-1a");
});

test("normalizeIdentifier — strips leading/trailing hyphens", () => {
	assert.strictEqual(normalizeIdentifier("#1A#"), "1a");
});

test("normalizeIdentifier — handles already-normalized input unchanged", () => {
	assert.strictEqual(normalizeIdentifier("permian-basin-1a"), "permian-basin-1a");
});

test("normalizeIdentifier — case and punctuation variants normalize identically", () => {
	const a = normalizeIdentifier("permian basin #1A");
	const b = normalizeIdentifier("Permian-Basin-1a");
	assert.strictEqual(a, b, "case/punctuation variants must normalize to the same string");
});

test("normalizeIdentifier — 'No.' abbreviation becomes 'no' slug segment", () => {
	// "Permian Basin No. 1-A" → "permian-basin-no-1-a" is correct slug behavior.
	// "no-1-a" and "1a" stay different: deciding that they are one well is not a spelling question.
	assert.strictEqual(normalizeIdentifier("Permian Basin No. 1-A"), "permian-basin-no-1-a");
});
