import assert from "node:assert/strict";
import { test } from "node:test";
import { QADispositionWorkflow } from "../src/review-workflow.js";
import { ref, who, written } from "./fixtures/qa.js";
import { reviewFixture } from "./fixtures/review.js";

const grant = ({ reviewId, packetDigest, grantId }: { reviewId: string; packetDigest: string; grantId?: string }) => ({
	reviewId,
	packetDigest,
	grantId,
});

test("an approved disposition survives a restart, is recorded once, and the result stays FAIL", async () => {
	const f = await reviewFixture();
	let reopened: QADispositionWorkflow | undefined;
	try {
		const prepared = await f.workflow.prepare(await f.candidate(), who, null);
		await assert.rejects(
			f.workflow.decide(prepared.reviewId, prepared.packetDigest, "approve", "Self approval", who),
			/authority_denied/,
		);
		const approved = await f.workflow.decide(
			prepared.reviewId,
			prepared.packetDigest,
			"approve",
			"Reviewed the scoped exception; FAIL remains",
			f.reviewer,
		);
		f.workflow.close();
		reopened = new QADispositionWorkflow(f.directory, f.options);
		const result = await reopened.execute(grant(approved), who);
		assert.equal(result.stored, true);
		assert.match(result.uri, /^urn:qa:/);
		assert.deepEqual(await reopened.execute(grant(approved), who), result);
		assert.equal(reopened.findingCount(), 1);
		assert.equal((await f.service.report(ref, undefined, who)).summary.status, "FAIL");
		f.refuse("input", "access_denied");
		await assert.rejects(reopened.execute(grant(approved), who), /verification_unavailable/);
	} finally {
		reopened?.close();
		f.close();
	}
});

test("an invented result, an invented policy or a changed one is refused", async () => {
	const f = await reviewFixture();
	try {
		for (const change of [
			(d: Awaited<ReturnType<typeof f.candidate>>["disposition"]) => (d.observedReport.summary.status = "PASS"),
			(d: Awaited<ReturnType<typeof f.candidate>>["disposition"]) => (d.policy.allowCriticalExceptions = true),
		]) {
			const invented = structuredClone(await f.candidate());
			change(invented.disposition);
			await assert.rejects(f.workflow.prepare(invented, who, null), /source_fidelity_mismatch/);
		}
		const candidate = await f.candidate();
		f.dispositionPolicy.allowedActions = ["defer"];
		f.bind();
		await assert.rejects(f.workflow.prepare(candidate, who, null), /unverified_inputs/);
		assert.equal(f.workflow.findingCount(), 0);
	} finally {
		f.close();
	}
});

test("a disposition cannot outlast the right to review it, and a draft never asks for that", async () => {
	const f = await reviewFixture();
	try {
		f.policy.expiresAt = "2026-12-28T12:10:00.000Z";
		await assert.rejects(f.workflow.prepare(await f.candidate(), who, null), /disposition_denied/);
		const { disposition } = await f.workflow.compose(ref, written(f.proposal), "r1", who);
		assert.equal(disposition.proposal.expiresAt, f.policy.expiresAt);
	} finally {
		f.close();
	}
});

test("rules that changed after the submission end the review", async () => {
	const f = await reviewFixture();
	try {
		const prepared = await f.workflow.prepare(await f.candidate(), who, null);
		f.profile.revision = "r2";
		f.bind();
		await assert.rejects(f.workflow.status(prepared.reviewId, who), /access_denied|revision_mismatch/);
		assert.equal(f.workflow.findingCount(), 0);
	} finally {
		f.close();
	}
});

test("requested changes need a new revision, and the old one can no longer be approved", async () => {
	const f = await reviewFixture();
	try {
		const first = await f.workflow.prepare(await f.candidate(), who, null);
		await f.workflow.decide(first.reviewId, first.packetDigest, "request_changes", "Say who confirmed it", f.reviewer);
		f.proposal.proposal.reason = "Confirmed by the data owner on 28 December; the file stays as it is";
		const second = await f.workflow.prepare(await f.candidate("r2"), who, first.packetDigest);
		await assert.rejects(
			f.workflow.decide(first.reviewId, first.packetDigest, "approve", "Old revision", f.reviewer),
			/revision_mismatch/,
		);
		const approved = await f.workflow.decide(second.reviewId, second.packetDigest, "approve", "Checked", f.reviewer);
		assert.equal((await f.workflow.execute(grant(approved), who)).stored, true);
		assert.equal((await f.service.report(ref, undefined, who)).summary.counts.failed, 1);
	} finally {
		f.close();
	}
});
