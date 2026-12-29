import assert from "node:assert/strict";
import { test } from "node:test";
import { ResearchPacketService } from "../src/research-service.js";
import { PUBLISHED, ref, researchFixture, who, written } from "./fixtures/research.js";

test("current scoped sources support exact citations, draft work and source metadata", async () => {
	const f = researchFixture();
	const inputs = await f.service.inspect(ref, who);
	assert.equal(inputs.sourceArtifacts.length, 3);
	const result = await f.service.draft(ref, f.proposal, "r1", who);
	assert.equal(result.work.status, "ready_for_review");
	assert.equal(result.work.evidence.length, 3);
	assert.equal(result.research.findings.length, 2);
	assert.equal(result.research.disagreements.length, 1);
});
test("wrong principal, revoked rights, changed bytes and task revisions fail before delivery", async () => {
	const f = researchFixture();
	await assert.rejects(f.service.inspect(ref, { ...who, customerId: "other" }));
	await assert.rejects(f.service.inspect({ ...ref, revision: "r2" }, who));
	f.revoke();
	await assert.rejects(f.service.draft(ref, f.proposal, "r1", who));
});
test("export rights are required for drafts and current authority is checked after content scans", async () => {
	const f = researchFixture();
	f.setOperations(["read"]);
	await f.service.inspect(ref, who);
	await assert.rejects(f.service.draft(ref, f.proposal, "r1", who));
	const g = researchFixture();
	let scans = 0;
	g.setGuard(async () => {
		if (++scans === 6) g.revoke();
		return true;
	});
	await assert.rejects(g.service.inspect(ref, who));
});
test("only bound source references can be read; raw network or file locators are rejected", async () => {
	const f = researchFixture();
	for (const id of ["http://127.0.0.1/private", "file:///etc/passwd", "unconfigured-source"])
		await assert.rejects(f.service.readSource({ id, revision: "r1" }, who));
});

test("a future research cut cannot make future source dates look contemporaneous", async () => {
	const f = researchFixture();
	f.plan.asOf = "2026-12-02T00:00:00Z";
	f.corpus.documents[0].publishedAt = "2026-12-01T00:00:00Z";
	f.corpus.documents[0].retrievedAt = "2026-12-01T10:00:00Z";
	f.texts.set("plan", JSON.stringify(f.plan));
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	await assert.rejects(f.service.inspect(ref, who), /future_research_date/);
});

test("a future retrieval receipt cannot make a currently captured source usable", async () => {
	const f = researchFixture();
	const fetch = f.options.fetchSource;
	const fetchSource = async (...args: Parameters<typeof fetch>) => {
		const result = await fetch(...args);
		result.artifact.retrievedAt = "2026-12-01T00:00:00Z";
		return result;
	};
	const service = new ResearchPacketService({ ...f.options, fetchSource });
	await assert.rejects(service.inspect(ref, who), /future_source_date/);
});

test("a published document is one more document to quote, with its own dates, and changes no other finding", async () => {
	const f = researchFixture();
	const before = await f.service.draft(ref, f.proposal, "r1", who);
	f.addPublication();
	const { documents } = await f.service.inspect(ref, who);
	const published = documents.at(-1);
	assert.deepEqual(published?.documentRef, { id: PUBLISHED.id, revision: PUBLISHED.revision });
	assert.deepEqual([published?.publishedAt, published?.dataAsOf], [PUBLISHED.publishedAt, null]);
	const [, { id, text }] = PUBLISHED.sections;
	const page = await f.service.readEvidence(ref, { documentRef: published?.documentRef, sectionId: id }, who);
	assert.deepEqual([page.text, page.sourceArtifact.evidence.id], [text, "evidence.publications"]);
	const draft = written(f.proposal);
	draft.findings.push({ questionId: "q.activity", documentRef: page.documentRef, sectionId: id, quote: text });
	const { research, work } = await f.service.compose(ref, draft, "r1", who);
	assert.deepEqual(
		research.findings.slice(0, 2).map(({ statement, citation }) => [statement, citation]),
		before.research.findings.map(({ statement, citation }) => [statement, citation]),
	);
	assert.equal(research.findings[2].statement, text);
	assert.deepEqual([work.status, work.evidence.length], ["ready_for_review", 4]);
	assert.ok(research.coverageGaps.some((gap) => gap.code === "data_date_unknown" && gap.documentId === PUBLISHED.id));
});

test("the coverage names each question's documents with their age, and says what it does not know", async () => {
	const f = researchFixture();
	f.corpus.documents[0].publishedAt = null;
	f.corpus.documents.pop();
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const { research } = await f.service.coverage(ref, who);
	const [{ requiredDocuments }] = research.questions;
	assert.deepEqual(requiredDocuments, [
		{
			documentId: "doc.operator",
			supplied: true,
			publisher: "Synthetic Acme operator",
			publishedAt: null,
			ageInDays: null,
			// Without the words, a small model made up both numbers of a declared disagreement: "one says 50, the other 45".
			firstWords: "Préface 🛢️ Acme reported 12 active rigs. Synthetic operator note; no real field measurement is…",
			sectionsToRead: ["activity"],
		},
		{ documentId: "doc.bulletin", supplied: false },
	]);
	assert.equal(research.status, "blocked");
	assert.deepEqual(
		research.coverageGaps.map(({ code }) => code),
		["required_source_unavailable", "publication_date_unknown"],
	);
	assert.equal(research.sourcesAgree, "unknown");
	assert.deepEqual(research.disagreements, f.plan.knownDisagreements);
	const whole = await researchFixture().service.coverage(ref, who);
	assert.equal(whole.research.questions[0].requiredDocuments[0].ageInDays, 1);
});

test("the server writes the identities, the subject and the place of a quote, and refuses with the way out", async () => {
	const f = researchFixture();
	const draft = written(f.proposal);
	const { research } = await f.service.compose(ref, draft, "r1", who);
	assert.deepEqual(
		research.findings.map(({ id, subject }) => [id, subject]),
		[
			["finding.1", "Acme"],
			["finding.2", "Acme"],
		],
	);
	const refused = (change: (d: typeof draft) => void, reason: RegExp) => {
		const wrong = structuredClone(draft);
		change(wrong);
		return assert.rejects(f.service.compose(ref, wrong, "r1", who), reason);
	};
	await refused((d) => (d.findings[1].quote = "Nobody wrote this."), /quote_unavailable \(finding 2\)/);
	await refused(
		(d) => (d.findings[0].questionId = "q1"),
		/question_unknown \(finding 1, the questions are q\.activity\)/,
	);
	await refused(
		(d) => (d.findings[0].documentRef.id = "doc.other"),
		/evidence_unavailable \(finding 1, the sections are doc\.operator r1: activity; doc\.bulletin r1: activity\)/,
	);
	await refused(
		(d) => (d.interpretation = { text: "Activity is flat.", documentIds: ["doc.other"] }),
		/uncited_interpretation \(no finding quotes doc\.other\)/,
	);
});

test("a document that no question may use cannot support a finding", async () => {
	const f = researchFixture();
	f.addPublication();
	f.plan.optionalDocumentIds = [];
	f.texts.set("plan", JSON.stringify(f.plan));
	f.bind();
	const draft = written(f.proposal);
	const [{ id, text }] = PUBLISHED.sections;
	const documentRef = { id: PUBLISHED.id, revision: PUBLISHED.revision };
	draft.findings.push({ questionId: "q.activity", documentRef, sectionId: id, quote: text });
	await assert.rejects(
		f.service.compose(ref, draft, "r1", who),
		/question_evidence_mismatch \(finding 3, q\.activity may use doc\.operator, doc\.bulletin\)/,
	);
});

test("a document can be found by what it is about, and not only by its ID", async () => {
	const f = researchFixture();
	f.addPublication();
	const { documents, ...inputs } = await f.service.inspect(ref, who);
	const notice = documents.find(({ documentRef }) => documentRef.id === PUBLISHED.id);
	assert.deepEqual(
		notice?.sections.map(({ sectionId, firstWords }) => [sectionId, firstWords]),
		[
			["title", "Synthetic Notice of Lease Sale"],
			["abstract", "The Bureau will open bids for a synthetic lease sale on December 9, 2026."],
		],
	);
	assert.match(inputs.documentsMeaning, /also for a question that is not in the plan/);
	assert.ok(!("reviewStatus" in inputs), "a list of inputs is no work, so nothing of it waits for a review");
});

test("the coverage names the other documents too, and says where the words are", async () => {
	const f = researchFixture();
	f.addPublication();
	const { research } = await f.service.coverage(ref, who);
	assert.deepEqual(
		research.otherDocuments.map(({ documentId, firstWords, sectionsToRead }) => [
			documentId,
			firstWords,
			sectionsToRead,
		]),
		[[PUBLISHED.id, "Synthetic Notice of Lease Sale", ["title", "abstract"]]],
	);
	assert.match(research.wordsMeaning, /firstWords is only the start.*read_research_evidence/);
	assert.deepEqual((await researchFixture().service.coverage(ref, who)).research.otherDocuments, []);
});

test("only the first words of a long section are shown, and they end with a whole word", async () => {
	const f = researchFixture();
	f.corpus.documents[0].sections[0].text = "word ".repeat(60).trim();
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const [{ sections }] = (await f.service.inspect(ref, who)).documents;
	assert.match(sections[0].firstWords, /^(word ?){15,}…$/);
	assert.ok(sections[0].firstWords.length <= 100);
});

test("a gap says in words what is open, so that nobody takes a supplied document for a missing one", async () => {
	const f = researchFixture();
	f.addPublication();
	f.plan.optionalDocumentIds.push("doc.absent");
	f.texts.set("plan", JSON.stringify(f.plan));
	f.bind();
	const { research } = await f.service.coverage(ref, who);
	assert.deepEqual(
		research.coverageGaps.map(({ code, documentId, supplied, meaning }) => [code, documentId, supplied, meaning]),
		[
			["optional_source_unavailable", "doc.absent", false, "This document was not supplied. No question needs it."],
			["data_date_unknown", PUBLISHED.id, true, "The document is here. Only the date of its data is not stated."],
		],
	);
});

test("the state of the coverage says in words whether a required document is missing", async () => {
	const f = researchFixture();
	f.addPublication();
	const partial = (await f.service.coverage(ref, who)).research;
	assert.equal(partial.status, "partial");
	assert.match(partial.statusMeaning, /^Every document that a question needs is here\./);
	const complete = (await researchFixture().service.coverage(ref, who)).research;
	assert.equal(complete.status, "ready-for-review");
	assert.match(complete.statusMeaning, /nothing about whether they are right/);
	const g = researchFixture();
	g.corpus.documents.pop();
	g.plan.knownDisagreements = [];
	g.texts.set("corpus", JSON.stringify(g.corpus)).set("plan", JSON.stringify(g.plan));
	g.bind();
	const blocked = (await g.service.coverage(ref, who)).research;
	assert.equal(blocked.status, "blocked");
	assert.match(blocked.statusMeaning, /missing, too old or wrongly dated/);
});

test("a quote whose line break was written as a space is kept as the source has it", async () => {
	const f = researchFixture();
	const words = written(f.proposal);
	const section = f.corpus.documents[0].sections[0].text;
	words.findings[0].quote = section.replace(/\s+/g, " ");
	const { research } = await f.service.compose(ref, words, "r1", who);
	assert.equal(research.findings[0].statement, section);
	assert.equal(research.findings[0].citation.quote, section);
	words.findings[0].quote = `"${section}"`;
	await assert.rejects(f.service.compose(ref, words, "r1", who), { code: "quote_unavailable" });
});
