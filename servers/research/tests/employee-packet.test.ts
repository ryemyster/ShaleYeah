import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import {
	buildResearchPacket,
	citeResearch,
	inspectResearchSources,
	parseResearchInputs,
} from "../src/research-packet.js";

const oracle = JSON.parse(fs.readFileSync(new URL("./fixtures/source-oracles.json", import.meta.url), "utf8"));
function fixture() {
	const { plan, documents, policy } = structuredClone(oracle);
	const corpus = { version: "0.1.0", documents };
	const findings = oracle.independentWitnesses.slice(0, 2).map((w: any, index: number) => ({
		id: `finding.${index}`,
		questionId: "q.activity",
		subject: "Acme",
		statement: w.quote,
		citation: {
			documentRef: { id: w.documentId, revision: "r1" },
			sectionId: w.sectionId,
			quote: w.quote,
			startByte: w.startByte,
			endByte: w.endByte,
			normalizedTextSha256: w.normalizedTextSha256,
		},
	}));
	return {
		plan,
		corpus,
		policy,
		proposal: {
			version: "0.1.0",
			summary: "Two attributed activity reports require relevance review",
			findings,
			interpretation: null,
		},
	};
}
test("actual independent witnesses retain disagreements without inventing consensus or authority", () => {
	const f = fixture();
	const p = buildResearchPacket(f.plan, f.corpus, f.policy, f.proposal);
	assert.deepEqual(
		p.findings.map((v: any) => v.statement),
		oracle.independentWitnesses.slice(0, 2).map((v: any) => v.quote),
	);
	assert.deepEqual(p.disagreements, f.plan.knownDisagreements);
	assert.equal(p.confidence, null);
	assert.equal(p.summaryStatus, "unverified");
	assert.equal(p.reviewStatus, "unreviewed");
	assert.equal(p.memoryPromotionAllowed, false);
	assert.equal(p.professionalAcceptance, false);
});
test("citation lookup uses bytes, rejects both malformed surrogates and requires repeated occurrence", () => {
	const f = fixture();
	const selection = { documentRef: { id: "doc.operator", revision: "r1" }, sectionId: "activity", quote: "🛢️" };
	const citation = citeResearch(f.corpus, selection);
	assert.equal(citation.startByte, 9);
	assert.equal(citation.endByte, 16);
	for (const quote of ["\ud83d", "\udee2"]) assert.throws(() => citeResearch(f.corpus, { ...selection, quote }));
	const text = "Acme reported 12 active rigs.";
	f.corpus.documents[0].sections[0].text = `${text}\n${text}`;
	assert.throws(() => citeResearch(f.corpus, { ...selection, quote: text }));
	assert.equal(citeResearch(f.corpus, { ...selection, quote: text, occurrence: 1 }).startByte, 30);
});
test("model statements, subjects, hashes, byte offsets and source revisions cannot forge source facts", () => {
	for (const mutate of [
		(f: any) => {
			f.proposal.findings[0].statement = "The basin is expanding";
		},
		(f: any) => {
			f.proposal.findings[0].subject = "Other company";
		},
		(f: any) => {
			f.proposal.findings[0].citation.startByte = 0;
		},
		(f: any) => {
			f.proposal.findings[0].citation.normalizedTextSha256 = "0".repeat(64);
		},
		(f: any) => {
			f.corpus.documents[0].revision = "r2";
		},
	]) {
		const f = fixture();
		mutate(f);
		assert.throws(() => buildResearchPacket(f.plan, f.corpus, f.policy, f.proposal));
	}
});
test("unknown publication, exact duplicates and missing optional sources are visible", () => {
	const f = fixture();
	f.corpus.documents[0].publishedAt = null;
	f.plan.optionalDocumentIds = ["doc.optional"];
	f.corpus.documents[1].sections[0].text = f.corpus.documents[0].sections[0].text;
	const s = inspectResearchSources(f.plan, f.corpus, f.policy);
	assert.ok(s.coverageGaps.some((g: any) => g.code === "publication_date_unknown"));
	assert.ok(s.coverageGaps.some((g: any) => g.code === "optional_source_unavailable"));
	assert.deepEqual(s.duplicateGroups, [["doc.operator", "doc.bulletin"]]);
	assert.equal(s.uniqueSectionHashes, 1);
});
test("stale/future or missing required sources cannot claim complete coverage", () => {
	for (const publishedAt of ["2020-01-01T00:00:00Z", "2026-12-01T00:00:00Z"]) {
		const f = fixture();
		f.corpus.documents[0].publishedAt = publishedAt;
		assert.equal(inspectResearchSources(f.plan, f.corpus, f.policy).status, "blocked");
	}
	const f = fixture();
	f.corpus.documents.pop();
	assert.equal(inspectResearchSources(f.plan, f.corpus, f.policy).status, "blocked");
});
test("closed inputs reject duplicate identity, malformed text and model-supplied authority", () => {
	const f = fixture();
	f.corpus.documents.push(structuredClone(f.corpus.documents[0]));
	assert.throws(() => parseResearchInputs(f.plan, f.corpus, f.policy));
	const g = fixture();
	g.corpus.documents[0].sections[0].text = "\ud83d";
	assert.throws(() => parseResearchInputs(g.plan, g.corpus, g.policy));
	const h = fixture();
	(h.proposal as any).reviewStatus = "approved";
	assert.throws(() => buildResearchPacket(h.plan, h.corpus, h.policy, h.proposal));
});
test("source hashes use the full exact section rather than the quote alone", () => {
	const f = fixture();
	const c = citeResearch(f.corpus, {
		documentRef: { id: "doc.operator", revision: "r1" },
		sectionId: "activity",
		quote: "🛢️",
	});
	assert.equal(
		c.normalizedTextSha256,
		createHash("sha256").update(f.corpus.documents[0].sections[0].text).digest("hex"),
	);
});
