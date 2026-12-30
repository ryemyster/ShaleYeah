import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import { reviewJson } from "@shaleyeah/sdk";
import { buildInvestmentPacket, reconcileInvestment } from "../src/investment-packet.js";

const oracle = JSON.parse(fs.readFileSync(new URL("./fixtures/source-oracles.json", import.meta.url), "utf8"));
const labels = JSON.parse(fs.readFileSync(new URL("./fixtures/case-labels.json", import.meta.url), "utf8"));
const base = () => structuredClone(oracle);
function changed(label: (typeof labels)[number]) {
	const result = base();
	for (const change of label.changes) {
		let target = result;
		for (const part of change.path.slice(0, -1)) target = target[part];
		target[change.path.at(-1)] = structuredClone(change.value);
	}
	return result;
}
function proposal(f: ReturnType<typeof base>) {
	return {
		version: "0.1.0",
		summary: "Advisory comparison of the supplied opportunity, exact specialist reviews and current mandate",
		observations: f.plan.questions.flatMap((q: (typeof f.plan.questions)[number]) =>
			q.requiredEvidenceRefs.map((ref: (typeof q.requiredEvidenceRefs)[number]) => {
				const d = f.corpus.documents.find((row: (typeof f.corpus.documents)[number]) => row.evidenceRef.id === ref.id);
				const text = d.sections[0].text;
				return {
					observationRef: { id: `observation.${q.id}.${ref.id}`, revision: "r1" },
					questionId: q.id,
					kind: "source_reported",
					statement: text,
					citations: [
						{
							evidenceRef: ref,
							sectionId: d.sections[0].sectionId,
							startByte: 0,
							endByte: Buffer.byteLength(text),
							quote: text,
							sha256: createHash("sha256").update(text).digest("hex"),
						},
					],
				};
			}),
		),
	};
}
test("reconciles independently frozen spend, bid limits and portfolio fractions without capital authority", () => {
	const f = base(),
		p = reconcileInvestment(f.plan, f.corpus, f.policy);
	assert.deepEqual(p.exceptions, []);
	assert.equal(p.status, "ready-for-review");
	assert.equal(p.bid.totalSpend, "10500000.00");
	assert.equal(p.bid.nonPriceCosts, "1500000.00");
	assert.equal(p.bid.effectiveBidCeiling, "9250000.00");
	assert.equal(p.portfolio.beforeFraction, "1/3");
	assert.equal(p.portfolio.afterFraction, "3/7");
	assert.equal(p.mandateAssessment, "within-declared-mandate");
	assert.equal(p.specialistReviews[0].workReviewStatus, "unreviewed");
	assert.equal(p.specialistReviews[0].reviewStatus, "approved-private-diligence");
	assert.deepEqual(p.specialistReviews[1].dissent, f.corpus.specialists[1].dissent);
	for (const key of [
		"capitalApproval",
		"bindingBid",
		"transactionApproval",
		"professionalAcceptance",
		"publicationAllowed",
		"memoryPromotionAllowed",
	])
		assert.equal(p[key], false);
});
for (const label of labels.filter(
	(r: (typeof labels)[number]) => !r.packetChanges.length && !r.runtimeChanges.length && !r.workChanges.length,
)) {
	test(`frozen independent Investment input case: ${label.id}`, () => {
		const f = changed(label);
		if (label.parseError) return assert.throws(() => reconcileInvestment(f.plan, f.corpus, f.policy), /invalid_inputs/);
		const p = reconcileInvestment(f.plan, f.corpus, f.policy);
		for (const code of label.exceptionCodes)
			assert.ok(
				p.exceptions.some((r) => r.code === code),
				`${label.id}: ${code}`,
			);
		assert.equal(p.status, label.exceptionCodes.length ? "needs-input" : "ready-for-review");
		for (const key of ["totalSpend", "nonPriceCosts", "effectiveBidCeiling"])
			if (label.expected[key]) assert.equal(p.bid[key], label.expected[key]);
		if (label.expected.mandateAssessment) assert.equal(p.mandateAssessment, label.expected.mandateAssessment);
		if (label.expected.portfolioAfter) assert.equal(p.portfolio.afterFraction, label.expected.portfolioAfter);
		assert.equal(p.capitalApproval, false);
	});
}
test("literal quotations, required evidence, dissent and limits survive an employee proposal", () => {
	const f = base(),
		proposed = proposal(f),
		p = buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed);
	assert.equal(p.summaryStatus, "unverified");
	assert.equal(p.observations.length, 4);
	assert.deepEqual(p.specialistReviews[1].dissent, f.corpus.specialists[1].dissent);
	for (const forged of [{ startByte: 1 }, { quote: "approved for investment" }, { sha256: "0".repeat(64) }]) {
		const changed = structuredClone(proposed);
		Object.assign(changed.observations[0].citations[0], forged);
		assert.throws(() => buildInvestmentPacket(f.plan, f.corpus, f.policy, changed), /invalid_citation/);
	}
});
test("a proposal cannot smuggle output paths, missing coverage or a rewritten source statement", () => {
	const f = base(),
		proposed = proposal(f);
	assert.throws(
		() => buildInvestmentPacket(f.plan, f.corpus, f.policy, { ...proposed, outputPath: "/tmp/capital" }),
		/invalid_proposal/,
	);
	assert.throws(
		() => buildInvestmentPacket(f.plan, f.corpus, f.policy, { ...proposed, observations: [] }),
		/missing_observation/,
	);
	proposed.observations[0].statement = "The coordinator approved the bid";
	assert.throws(() => buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed), /source_statement_mismatch/);
});

test("current export metadata cannot refresh stale original specialist evidence", () => {
	const f = base();
	f.corpus.specialists[0].work.evidence[0].asOf = "2020-01-01T00:00:00Z";
	f.policy.reviewAuthorities[0].workSha256 = createHash("sha256")
		.update(reviewJson(f.corpus.specialists[0].work))
		.digest("hex");
	const p = reconcileInvestment(f.plan, f.corpus, f.policy);
	assert.equal(p.status, "needs-input");
	assert.ok(p.exceptions.some((r) => r.code === "stale_source"));
});

test("exported specialist limits must retain the original work uncertainty", () => {
	const f = base();
	f.corpus.specialists[0].limits = "No limitations remain";
	const p = reconcileInvestment(f.plan, f.corpus, f.policy);
	assert.equal(p.status, "needs-input");
	assert.ok(p.exceptions.some((r) => r.code === "upstream_integrity_mismatch"));
});

test("original specialist evidence cannot hide a future UTC day behind a local offset", () => {
	const f = base();
	f.corpus.specialists[0].work.evidence[0].asOf = "2026-12-02T23:00:00-03:00";
	f.policy.reviewAuthorities[0].workSha256 = createHash("sha256")
		.update(reviewJson(f.corpus.specialists[0].work))
		.digest("hex");
	const p = reconcileInvestment(f.plan, f.corpus, f.policy);
	assert.equal(p.status, "needs-input");
	assert.ok(p.exceptions.some((r) => r.code === "future_source"));
});

test("malformed Unicode cannot masquerade as a literal replacement-character citation", () => {
	const f = base();
	f.corpus.documents[0].sections[0].text = String.fromCharCode(0xfffd);
	const proposed = proposal(f);
	const citation = proposed.observations[0].citations[0];
	assert.equal(buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed).observations.length, 4);
	citation.quote = String.fromCharCode(0xd800);
	proposed.observations[0].statement = citation.quote;
	assert.throws(() => buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed), /invalid_citation/);
});

test("malformed source Unicode cannot be silently replaced when verifying a citation", () => {
	const f = base();
	f.corpus.documents[0].sections[0].text = String.fromCharCode(0xfffd);
	const proposed = proposal(f);
	assert.equal(buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed).observations.length, 4);
	f.corpus.documents[0].sections[0].text = String.fromCharCode(0xd800);
	assert.throws(() => buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed), /invalid_citation/);
});

test("a refusal names the answer or the question that it means", () => {
	const f = base();
	const refuse = (change: (p: ReturnType<typeof proposal>) => void, reason: RegExp) => {
		const proposed = proposal(f);
		change(proposed);
		assert.throws(() => buildInvestmentPacket(f.plan, f.corpus, f.policy, proposed), reason);
	};
	refuse(
		(p) => (p.observations[1].questionId = "q2"),
		/question_revision_mismatch \(observation 2, the questions are /,
	);
	// All at once. A model that was told of one missing quote asked the person for it.
	refuse(
		(p) => p.observations.splice(0, 2),
		/missing_observation \(\S+ needs a quote from evidence\.\S+; \S+ needs a quote from evidence\./,
	);
	refuse((p) => p.observations.push(p.observations[0]), /duplicate_observation/);
});
