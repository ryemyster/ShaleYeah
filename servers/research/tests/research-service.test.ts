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
		{ documentId: "doc.operator", supplied: true, publishedAt: null, ageInDays: null },
		{ documentId: "doc.bulletin", supplied: false, publishedAt: null, ageInDays: null },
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
