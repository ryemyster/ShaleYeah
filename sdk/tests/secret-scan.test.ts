import assert from "node:assert/strict";
import { test } from "node:test";
import { containsSecret } from "../src/secret-scan.js";

const secret = "fixture/key+1";
const escaped = [...secret].map((letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`).join("");

for (const [name, text] of [
	["as it is", `{"note":"${secret}"}`],
	["with JSON escapes", `{"note":"${escaped}"}`],
	["with an escaped slash", '{"note":"fixture\\/key+1"}'],
	["percent-encoded, beside another percent sign", `100% of ${encodeURIComponent(secret)}`],
	["in a value that a repeated key would hide", `{"note":"${escaped}","note":"clean"}`],
])
	test(`a secret is found ${name}`, () => assert.equal(containsSecret(text, secret), true));

test("ordinary text with percent signs and escapes is left alone", () => {
	assert.equal(containsSecret('{"note":"5% of \\u0041cme, C:\\\\temp"}', secret), false);
});
