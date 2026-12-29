import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
	attachProposal,
	calendarDay,
	checkCitation,
	evidenceDraftSchema,
	evidenceValues,
	projectDocumentSchema,
	quotedDraftSchema,
	withDecimals,
} from "../src/evidence-packet.js";
import { locateQuote } from "../src/quote.js";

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

test("a citation of a source with half a character is refused", () => {
	const inSection = (text: string) => [{ evidenceRef, sections: [{ sectionId: "basis", text }] }];
	const { sha256, ...found } = locateQuote("\ufffd", { quote: "\ufffd" }, refuse);
	const citation = { evidenceRef, sectionId: "basis", sha256, ...found };
	assert.deepEqual(checkCitation(inSection("\ufffd"), citation, refuse), citation);
	assert.throws(() => checkCitation(inSection("\ud800"), citation, refuse), { code: "invalid_citation" });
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

test("an answer to a question that nobody asked is refused with the questions that there are", () => {
	const named = (_code: string, where?: string) => new Error(where);
	const change = proposal(answer("depth"), answer("q2"));
	assert.throws(() => attachProposal(core, about, change, named), {
		message: "observation 2, the questions are depth, cost",
	});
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

test("a calculated value is read as a decimal and stays exact, so that nobody reads 12192/5 as 12,192", () => {
	const row = (value: string) => withDecimals({ rows: [{ targetTvdMetres: value }] }).rows[0].targetTvdMetres;
	const pairs = {
		"12192/5": "2438.4",
		"35/2": "17.5",
		"450000/1": "450000",
		"-1/8": "-0.125",
		"0/1": "0",
		"1/200": "0.005",
	};
	for (const [fraction, decimal] of Object.entries(pairs)) assert.equal(row(fraction), decimal);
	assert.equal(row("1/3"), "1/3", "a decimal without an end would not be exact");
	assert.equal(row("1/0"), "1/0");
	const supplied = { label: "7/8", asOf: "2026-12-24", totalDays: null, count: 3, complete: true };
	assert.deepEqual(withDecimals(supplied), supplied, "words of the operator are never changed");
});

test("a day has to exist in the calendar", () => {
	for (const day of ["2026-02-28", "2028-02-29"]) assert.equal(calendarDay.safeParse(day).success, true, day);
	for (const day of ["2026-02-30", "2027-02-29", "2026-2-3", "yesterday"])
		assert.equal(calendarDay.safeParse(day).success, false, day);
});

test("a document of a project names its plan and one of the kinds that the role knows", () => {
	const schema = projectDocumentSchema(["case", "mandate"]);
	const document = {
		evidenceRef,
		projectRef: evidenceRef,
		planRef: evidenceRef,
		asOfDate: "2026-12-02",
		sourceStatus: "operator-attested",
		kind: "mandate",
		sections: documents[0].sections,
	};
	assert.equal(schema.safeParse(document).success, true);
	for (const wrong of [{ kind: "gossip" }, { sections: [] }, { approved: true }])
		assert.equal(schema.safeParse({ ...document, ...wrong }).success, false);
});

test("an answer that is a quote alone has no statement, no position and no hash", () => {
	const observation = { questionId: "depth", evidenceRef, sectionId: "basis", quote: "10000 ft" };
	assert.equal(quotedDraftSchema.safeParse({ summary: "Depth", observations: [observation] }).success, true);
	for (const added of [{ statement: "It is deep." }, { startByte: 0 }, { sha256: "0".repeat(64) }])
		assert.equal(
			quotedDraftSchema.safeParse({ summary: "Depth", observations: [{ ...observation, ...added }] }).success,
			false,
		);
});
