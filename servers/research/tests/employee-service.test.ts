import assert from "node:assert/strict";
import test from "node:test";
import { ref, researchFixture, who } from "./fixtures/research.js";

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
	f.options.fetchSource = async (...args: Parameters<typeof fetch>) => {
		const result = await fetch(...args);
		result.artifact.retrievedAt = "2026-12-01T00:00:00Z";
		return result;
	};
	await assert.rejects(f.service.inspect(ref, who), /future_source_date/);
});
