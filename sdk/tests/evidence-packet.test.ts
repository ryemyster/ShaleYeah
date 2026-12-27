import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { attachProposal, checkCitation, evidenceDraftSchema, evidenceValues } from "../src/evidence-packet.js";

const refuse = (code: string) => Object.assign(new Error(code), { code });
const evidenceRef = { id: "document.one", revision: "r1" };
const text = "Élodie 🛢 supplied a depth of 10000 ft.";
const documents = [{ evidenceRef, sections: [{ sectionId: "basis", text }] }];
const quoted = (quote: string) => {
	const startByte = Buffer.from(text).indexOf(quote);
	const sha256 = createHash("sha256").update(quote).digest("hex");
	return { evidenceRef, sectionId: "basis", startByte, endByte: startByte + Buffer.byteLength(quote), quote, sha256 };
};
const core = {
	status: "ready-for-review",
	total: "450000/1",
	coverage: { missingEvidenceRefs: [] },
	exceptions: [] as { code: string; evidenceRefs: (typeof evidenceRef)[] }[],
};
const about = { questions: [{ id: "depth" }, { id: "cost" }], requiredEvidenceRefs: [evidenceRef], documents };
const answer = (questionId: string, citations = [quoted("10000 ft")]) => ({
	observationRef: { id: `observation.${questionId}`, revision: "r1" },
	questionId,
	kind: "observation",
	statement: "The operator supplied it.",
	citations,
});
const proposal = (...observations: object[]) => ({ version: "0.1.0", summary: "Supplied depth", observations });

test("a citation is compared with the original bytes", () => {
	const citation = quoted("Élodie 🛢");
	assert.ok(citation.endByte > citation.quote.length, "bytes, and not characters");
	assert.deepEqual(checkCitation(documents, citation, refuse), citation);
	for (const forged of [
		{ quote: "Approved to spud" },
		{ startByte: 1 },
		{ endByte: 9999 },
		{ sha256: "0".repeat(64) },
		{ sectionId: "other" },
		{ evidenceRef: { ...evidenceRef, revision: "r2" } },
		{ approved: true },
	])
		assert.throws(() => checkCitation(documents, { ...citation, ...forged }, refuse), { code: "invalid_citation" });
	assert.throws(() => checkCitation([...documents, ...documents], citation, refuse), { code: "invalid_citation" });
});

test("answers stand beside the calculated result and change nothing in it", () => {
	const packet = attachProposal(core, about, proposal(answer("depth"), answer("cost")), refuse);
	assert.deepEqual([packet.status, packet.total, packet.exceptions], ["ready-for-review", "450000/1", []]);
	assert.deepEqual(packet.coverage.coveredQuestionIds, ["cost", "depth"]);
	assert.deepEqual(packet.coverage.missingEvidenceRefs, []);
});

test("an open question, a document that nobody quotes and an earlier exception all block the packet", () => {
	const blocked = { ...core, exceptions: [{ code: "missing_offset", evidenceRefs: [evidenceRef] }] };
	const packet = attachProposal(blocked, about, proposal(answer("depth", [])), refuse);
	assert.equal(packet.status, "needs-input");
	assert.deepEqual(
		packet.exceptions.map(({ code }) => code),
		["missing_offset", "missing_question_coverage", "missing_evidence_citation"],
	);
	assert.deepEqual(packet.coverage.missingQuestionIds, ["cost", "depth"]);
	assert.deepEqual(packet.coverage.missingCitedEvidenceRefs, [evidenceRef]);
});

for (const [name, change] of [
	["a question that nobody asked", proposal(answer("price"))],
	["the same answer twice", proposal(answer("depth"), answer("depth"))],
	["an approval beside the answers", { ...proposal(answer("depth")), operationalApproval: true }],
	["no answer", proposal()],
] as [string, object][])
	test(`${name} is refused`, () => {
		assert.throws(() => attachProposal(core, about, change, refuse), { code: "invalid_proposal" });
	});

test("the employee writes words, and never a position, a hash or a value", () => {
	const { evidenceRef: _ref, startByte: _start, endByte: _end, sha256, ...rest } = quoted("10000 ft");
	const written = { questionId: "depth", kind: "question", statement: "Which datum?" };
	const draft = (citation: object) => ({ summary: "Depth", observations: [{ ...written, citations: [citation] }] });
	assert.ok(evidenceDraftSchema.safeParse(draft({ evidenceRef, ...rest })).success);
	assert.ok(!evidenceDraftSchema.safeParse(draft({ evidenceRef, ...rest, sha256 })).success);
});

test("an amount in an operator's file is plain decimal text, so that nothing is rounded or read as another number", () => {
	const fits = (value: unknown) => evidenceValues.decimal.safeParse(value).success;
	assert.ok(["0", "450000", "12.5", "0.000001"].every(fits));
	assert.ok(
		[450000, "-1", "+1", "1e3", "012", "1,000", "1.", ".5", "0.0000001", "1234567890123", ""].every((v) => !fits(v)),
	);
});
