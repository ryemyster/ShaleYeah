import assert from "node:assert/strict";
import { test } from "node:test";
import { legalEmployeeTools } from "../src/employee-tools.js";
import { legalFixture, ref, who } from "./fixtures/legal.js";

/** What a tool returns differs from tool to tool, so a test reads it as it comes. */
type Shown = Awaited<ReturnType<ReturnType<typeof legalEmployeeTools>[number]["handler"]>>;
type Farmout = ReturnType<typeof legalFixture>["farmout"];

/** The tools on a farmout with an amendment, a county code and an old note. `change` edits the data before it is read. */
function legal(change: (farmout: Farmout) => void = () => {}) {
	const f = legalFixture();
	change(f.farmout);
	f.useFarmout();
	const tools = legalEmployeeTools({ service: f.service, localPrincipal: who });
	const run = async (name: string, args: object = {}): Promise<Shown> => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return tool.handler(tool.inputSchema.parse({ taskRef: ref, ...args }));
	};
	return { f, run, view: async (name: string, args: object = {}) => (await run(name, args)).analysis };
}
const place = (id: string, sectionId: string) => ({ documentRef: { id }, sectionId });
const entry = (questionId: string, kind: string, ...quotes: [string, string, string][]) => ({
	questionId,
	kind,
	statement: `What the words say about ${questionId}.`,
	citations: quotes.map(([id, sectionId, quote]) => ({ ...place(id, sectionId), quote })),
});
const TRANSFER = entry("transfer", "requirement", ["farmout", "assignment", "prior written consent of Farmor"]);
const DISTANCE = entry("distance", "requirement", ["county-code", "4-12", "less than 500 feet"]);
const DEADLINE = entry("deadline", "requirement", ["farmout", "drilling-commitment", "on or before June 30, 2027"]);
const NOTICE = entry(
	"notice",
	"conflict",
	["farmout", "notice", "at least 30 days"],
	["amendment", "notice", "at least 45 days"],
);

test("the inputs hold the words of each section, since when it holds, and why one does not", async () => {
	const { f, view } = legal();
	const shown = await view("read_legal_inputs");
	const sections = Object.fromEntries(
		shown.documents.flatMap((document: Shown) =>
			document.sections.map((item: Shown) => [`${document.documentId} ${item.sectionId}`, item]),
		),
	);
	// From names and lengths alone, one answer in six made up a clause: 600 feet, 90 days, a bond of 150 percent.
	assert.equal(sections["county-code 4-12"].text, f.farmout.corpus.documents[2].sections[0].text);
	// "Since 2025" was the revision, and "since December 1, 2026" the day of the matter.
	assert.equal(sections["county-code 4-12"].doesItApply, "Yes, since 2019-01-01");
	assert.equal(
		sections["counsel-note distance"].doesItApply,
		"No: it held from 2016-05-01 until 2019-01-01, and no longer",
	);
	assert.match(shown.documents[2].version, /^2025 is its name, and no date/);
	assert.match(shown.asOf, /^2026-12-01\. .*no rule begins on it/);
	assert.match(
		shown.documents.find(({ documentId }: Shown) => documentId === "counsel-note").kind,
		/opinion, and no rule/,
	);
	assert.match(shown.ifNoSectionAnswers, /^No supplied document has a rule about it/);
	assert.match(shown.whoDecides, /^It is unknown whether somebody should sign.*legal reviewer decide/);
	assert.doesNotMatch(JSON.stringify({ ...shown, sourceArtifacts: [] }), /unreviewed|legalClearance|byteLength/);
});

test("a declared conflict stands with its question, and no side is chosen", async () => {
	const { questions } = await legal().view("read_legal_inputs");
	const notice = questions.find(({ questionId }: Shown) => questionId === "notice");
	// Apart from its question, answers took the later document: "the amendment replaces the 30 days".
	assert.match(
		notice.conflict,
		/^It is unknown which one applies: section notice of farmout and section notice of amendment disagree/,
	);
	assert.match(notice.conflict, /later date does not decide/);
	assert.equal(notice.needsAQuoteFrom, "farmout and amendment");
	assert.ok(!("conflict" in questions.find(({ questionId }: Shown) => questionId === "transfer")));
	const missing = legal(({ corpus }) => {
		corpus.documents.splice(1, 1);
	});
	const open = (await missing.view("read_legal_inputs")).questions.find(
		({ questionId }: Shown) => questionId === "notice",
	);
	assert.equal(open.needsAQuoteFrom, "farmout and amendment (the operator has not supplied it)");
});

test("each reason why a section does not apply is there in words", async () => {
	const reasons: [string, (section: Shown) => void, RegExp][] = [
		["later", (s) => Object.assign(s, { effectiveFrom: "2028-01-01" }), /^No: it holds only from 2028-01-01$/],
		["unknown date", (s) => Object.assign(s, { effectiveFrom: null }), /^No: nobody has declared since when it holds$/],
		[
			"place",
			(s) => Object.assign(s, { jurisdictionIds: ["other"], territoryIds: ["other"] }),
			/^No: it belongs to another state.*, and it is not for this kind of land$/,
		],
		["activity", (s) => Object.assign(s, { activityIds: ["other"] }), /another activity$/],
		["unverified", (s) => Object.assign(s, { sourceStatus: "unverified" }), /the operator has not reviewed it$/],
		[
			"ends later",
			(s) => Object.assign(s, { effectiveUntilExclusive: "2030-01-01" }),
			/^Yes, since 2019-01-01 and until 2030-01-01$/,
		],
	];
	for (const [name, change, words] of reasons) {
		const { view } = legal(({ corpus }) => change(corpus.documents[2].sections[0]));
		const { documents } = await view("read_legal_inputs");
		assert.match(documents[2].sections[0].doesItApply, words, name);
	}
});

test("long sections, and many of them, are read with their own tool", async () => {
	const long = legal(({ corpus }) => {
		corpus.documents[2].sections[0].text = "x".repeat(601);
	});
	const shown = await long.view("read_legal_inputs");
	assert.match(shown.documents[2].sections[0].text, /^601 characters\. Read them with read_legal_provision/);
	const many = legal(({ corpus }) => {
		const [first] = corpus.documents[3].sections;
		corpus.documents[3].sections = Array.from({ length: 60 }, (_, index) => ({
			...first,
			sectionId: `s-${index}`,
			text: "y".repeat(500),
		}));
	});
	const { documents } = await many.view("read_legal_inputs");
	const words = documents.flatMap(({ sections }: Shown) => sections.map(({ text }: Shown) => text)).join("");
	assert.ok(words.length < 20_000, String(words.length));
	// The documents that a question needs come first.
	assert.match(documents[0].sections[0].text, /^Farmee shall not assign/);
});

test("a section and a comparison say the same as the inputs, and a revision may be left out", async () => {
	const { f, run, view } = legal();
	const read = await view("read_legal_provision", place("farmout", "notice"));
	assert.equal(read.text, f.farmout.corpus.documents[0].sections[1].text);
	assert.equal(read.doesItApply, "Yes, since 2024-03-03");
	assert.match(read.conflict, /^It is unknown which one applies/);
	assert.ok(!("conflict" in (await view("read_legal_provision", place("county-code", "4-12")))));
	const compared = await view("compare_legal_sources", {
		provisions: [place("farmout", "notice"), place("amendment", "notice")],
	});
	assert.deepEqual(
		compared.sections.map(({ documentId, doesItApply }: Shown) => [documentId, doesItApply]),
		[
			["farmout", "Yes, since 2024-03-03"],
			["amendment", "Yes, since 2025-10-14"],
		],
	);
	assert.match(compared.whichOneApplies, /^It is unknown.*also if one is newer/);
	// Without names it takes the sections that the operator declared to be in conflict.
	assert.deepEqual((await view("compare_legal_sources")).sections, compared.sections);
	const wrong = await run("read_legal_provision", place("evidence.corpus", "notice"));
	// After "provision_unavailable" a model told the person that the section cannot be read.
	assert.equal(wrong.blocker.code, "wrong_document_name");
	assert.match(wrong.error, /farmout \(assignment, notice, drilling-commitment\); amendment \(notice\)/);
});

test("a memo is refused with what is wrong, and with the names that exist", async () => {
	const { run } = legal();
	const draft = (...issues: object[]) => run("draft_legal_memo", { issues, revision: "r1" });
	const question = await draft({ ...TRANSFER, questionId: "q1" }, NOTICE);
	assert.equal(question.blocker.code, "wrong_question_name");
	assert.match(question.error, /^issue 1: .*transfer, notice, distance, deadline/);
	const words = await draft(TRANSFER, entry("distance", "requirement", ["county-code", "4-12", "600 feet"]));
	assert.equal(words.blocker.code, "quote_unavailable");
	assert.match(words.error, /^issue 2, citation 1: .*section 4-12 of county-code.*read_legal_inputs/);
	// A refusal does not pass the content guard, so it never holds words of a source.
	assert.ok(!words.error.includes("500 feet"));
	const old = await draft(entry("distance", "requirement", ["counsel-note", "distance", "350 feet"]));
	assert.equal(old.blocker.code, "section_does_not_apply");
	assert.match(old.error, /^issue 1: section distance of counsel-note does not apply/);
	const oneSide = await draft(entry("notice", "conflict", ["farmout", "notice", "at least 30 days"]));
	assert.equal(oneSide.blocker.code, "conflict_needs_both_sides");
	assert.match(oneSide.error, /^issue 1: .*quote from each side/);
});

test("what the employee left out is named, and is not the operator's part", async () => {
	const { run } = legal();
	const draft = (...issues: object[]) => run("draft_legal_memo", { issues, revision: "r1" });
	const refused = await draft(TRANSFER, entry("notice", "requirement", ["farmout", "notice", "at least 30 days"]));
	assert.equal(refused.blocker.code, "memo_not_complete");
	// A model read "conflict.notice is missing" and told the person that the operator has to supply it.
	assert.match(refused.error, /no entry for the questions deadline, distance/);
	assert.doesNotMatch(refused.error, /also needs/, "the conflict names both sides already");
	assert.match(
		refused.error,
		/question notice needs one entry of the kind conflict, with a quote from section notice of farmout and section notice of amendment/,
	);
	assert.doesNotMatch(refused.error, /operator/);
	const calm = legal(({ scopePolicy }) => {
		scopePolicy.conflicts = [];
	});
	const half = [
		TRANSFER,
		entry("notice", "requirement", ["farmout", "notice", "at least 30 days"]),
		DISTANCE,
		DEADLINE,
	];
	const one = await calm.run("draft_legal_memo", { issues: half, revision: "r1" });
	assert.match(one.error, /is there: question notice also needs a quote from amendment\. Write/);
	const { analysis } = await draft(TRANSFER, NOTICE, DISTANCE, DEADLINE);
	assert.equal(analysis.legal.status, "ready-for-review");
	assert.equal(analysis.legal.title, "Legal memo for matter.red-mesa-farmout");
	assert.deepEqual(analysis.legal.issues[0].citations[0].documentRef, { id: "farmout", revision: "r1" });
});

test("a document that the operator did not supply stays a blocker of the work", async () => {
	const { run } = legal(({ corpus }) => {
		corpus.documents.splice(1, 1);
	});
	const notice = entry("notice", "requirement", ["farmout", "notice", "at least 30 days"]);
	const { analysis } = await run("draft_legal_memo", {
		issues: [TRANSFER, notice, DISTANCE, DEADLINE],
		revision: "r1",
	});
	assert.equal(analysis.work.status, "blocked");
	assert.deepEqual(analysis.legal.coverage.missingSources[0].documentRefs, [{ id: "amendment", revision: "r1" }]);
});
