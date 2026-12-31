/** Geowiz writes the work that a reviewer sees. The Geologist adds its own words, and no measurement (#1166). */
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { geologyEmployeeTools } from "../src/employee-tools.js";
import { geologyService, taskFor } from "./fixtures/geology-service.js";
import { reviewFixture } from "./fixtures/review-fixture.js";
import { pluggableSourceConfig, sourceConfig } from "./fixtures/source-config.mjs";

const who = {
	subjectId: "operator",
	customerId: "operator-demo",
	employeeId: "employee.geologist",
	scopes: ["source:read", "geowiz:review", "geowiz:save"],
};
const words = (dataSource: string) => ({
	findingType: "formation",
	title: "The log reaches 8410 ft",
	summary: "Depth and curves were measured. No formation top is established.",
	confidence: 0.1,
	dataSource,
	assumptions: ["The header names the right well"],
	uncertainty: "Nobody has compared the log with core.",
});

async function workspace(t: TestContext) {
	const directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), "geowiz-draft-")));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, "approved.las");
	copyFileSync(new URL("sample-files/sample.las", import.meta.url), file);
	const config: AnyConnectorConfiguration = await sourceConfig(file, who);
	const { id, revision } = taskFor(config);
	return { directory, file, config, taskRef: { id, revision }, sourceId: config.sources[0].evidence.id };
}

/** Call a tool as the server does. */
async function call(service: ReturnType<typeof geologyService>, name: string, args: object) {
	const tool = geologyEmployeeTools({ service, localPrincipal: who }).find((item) => item.name === name);
	assert.ok(tool, `${name} is not offered`);
	return tool.handler(args);
}

test("control: Geowiz measures the log itself and labels the Geologist's words as unchecked", async (t) => {
	const { config, taskRef, sourceId } = await workspace(t);
	const { work, finding, sourceArtifacts } = await geologyService(config).draft(taskRef, words(sourceId), "r1", who);
	assert.deepEqual(finding, words(sourceId), "the words stay exactly as they were written");
	assert.equal(work.status, "ready_for_review");
	assert.deepEqual(work.review, { status: "unreviewed", decisionRefs: [] });
	assert.deepEqual(work.evidence, [config.sources[0].evidence]);
	assert.deepEqual(
		sourceArtifacts.map(({ evidence }) => evidence.id),
		[sourceId],
	);
	const values = work.findings.map(({ id, basis, value, unit }) => [id, basis, value, unit]);
	assert.deepEqual(values.slice(0, 3), [
		["finding.statement", "assumed", "The log reaches 8410 ft", "not_applicable"],
		["finding.depth.start", "measured", 8400, "FT"],
		["finding.depth.stop", "measured", 8410, "FT"],
	]);
	const unknown = work.findings.filter(({ basis }) => basis === "unknown").map(({ id }) => id);
	assert.ok(unknown.includes("finding.net-pay") && unknown.includes("finding.permeability"));
	assert.deepEqual(
		work.assumptions.map(({ statement }) => statement),
		[
			"The title, summary, confidence and uncertainty are the Geologist's own words. Geowiz did not check them.",
			"The header names the right well",
		],
	);
	assert.deepEqual([work.uncertainty, work.confidence], ["Nobody has compared the log with core.", 0.1]);
});

test("the reviewer is told which numbers of a finding stand in no measurement", async (t) => {
	// In a rehearsal a finding with "85% sample coverage" was submitted. The log has 100%.
	const { config, taskRef, sourceId } = await workspace(t);
	const statements = async (title: string, summary: string) => {
		const finding = { ...words(sourceId), title, summary };
		const { work } = await geologyService(config).draft(taskRef, finding, "r1", who);
		return work.assumptions.map(({ statement }) => statement);
	};
	const wrong = await statements("The log is 85% complete", "It has 7 curves down to 8,410 ft, and a gap of 33 ft.");
	assert.equal(wrong[1], "These numbers in the title or the summary stand in no measurement of the source: 85, 33.");
	const right = await statements("The log is 100% complete", "It has 7 curves down to 8,410 ft.");
	assert.ok(!right.some((statement) => statement.includes("no measurement")));
	const many = Array.from({ length: 2000 }, (_, index) => 90000 + index).join(" ");
	const [, named] = await statements("Many numbers", many);
	assert.match(named, /90000, .+, 90019 and 1980 more\.$/, "the work stays within the limits of the contract");
	// The digits of a hash measure nothing.
	const [digits] = /\d{4,}/.exec(config.sources[0].evidence.hash.value) ?? [""];
	const [, hashed] = await statements("The log", `Its hash holds ${digits}`);
	assert.ok(hashed.endsWith(`: ${digits}.`), hashed);
});

test("control: the same words and sources always give the same work, and a new revision a new artifact", async (t) => {
	const { config, taskRef, sourceId } = await workspace(t);
	const service = geologyService(config);
	const draft = (revision: string) => service.draft(taskRef, words(sourceId), revision, who);
	assert.deepEqual((await draft("r1")).work, (await draft("r1")).work);
	const [first, second] = [(await draft("r1")).work.artifact, (await draft("r2")).work.artifact];
	assert.equal(first.id, second.id);
	assert.notEqual(first.uri, second.uri);
});

test("control: a finding can rest on a map, which is described and not interpreted", async (t) => {
	const { directory } = await workspace(t);
	const file = path.join(directory, "field.gpkg");
	writeFileSync(file, readFileSync(new URL("sample-files/geology/field.gpkg", import.meta.url)));
	const config = await pluggableSourceConfig(file, who, "geopackage", []);
	const { id, revision } = taskFor(config);
	const { work } = await geologyService(config).draft(
		{ id, revision },
		words(config.sources[0].evidence.id),
		"r1",
		who,
	);
	assert.deepEqual(
		work.findings.map(({ id, basis, value }) => [id, basis, value]),
		[
			["finding.statement", "assumed", "The log reaches 8410 ft"],
			["finding.layers", "measured", 3],
		],
	);
});

test("edge: a withdrawn, changed or too old source stops the draft and says why", async (t) => {
	const { config, file, taskRef, sourceId } = await workspace(t);
	const service = geologyService(config);
	const refusal = async () => {
		const result = await call(service, "draft_finding", { taskRef, finding: words(sourceId), revision: "r1" });
		assert.equal(result.success, false);
		assert.equal("analysis" in result, false);
		return (result.blocker as { code: string }).code;
	};
	config.grant.revoked = true;
	assert.equal(await refusal(), "access_denied");
	config.grant.revoked = false;
	const bytes = readFileSync(file);
	writeFileSync(file, `${bytes}\n# changed`);
	assert.equal(await refusal(), "revision_mismatch");
	writeFileSync(file, bytes);
	config.sources[0].evidence.asOf = "1900-01-01T00:00:00Z";
	const old = await call(geologyService(config), "draft_finding", {
		taskRef,
		finding: words(sourceId),
		revision: "r1",
	});
	assert.deepEqual(old.blocker, { code: "stale_evidence" });
});

test("edge: a source outside the task, another task or a missing word is refused", async (t) => {
	const { config, taskRef, sourceId } = await workspace(t);
	const service = geologyService(config);
	const code = async (args: object) =>
		(await call(service, "draft_finding", { taskRef, finding: words(sourceId), revision: "r1", ...args })).blocker;
	assert.deepEqual(await code({ finding: words("evidence.other") }), { code: "unknown_source" });
	assert.deepEqual(await code({ taskRef: { ...taskRef, revision: "r9" } }), { code: "revision_mismatch" });
	const { uncertainty: _missing, ...incomplete } = words(sourceId);
	assert.deepEqual(await code({ finding: incomplete }), { code: "invalid_arguments" });
	assert.deepEqual(await code({ finding: { ...words(sourceId), findingType: "document" } }), {
		code: "invalid_arguments",
	});
});

test("boundary: a caller cannot supply a measurement, evidence, an approval or a secret", async (t) => {
	const { config, taskRef, sourceId } = await workspace(t);
	const service = geologyService(config, { contentGuard: async (text) => !text.includes("fixture-secret-value") });
	const code = async (finding: object) =>
		(await call(service, "draft_finding", { taskRef, finding, revision: "r1" })).blocker;
	for (const extra of [
		{ work: {} },
		{ evidence: [] },
		{ metadata: { netPay: 40 } },
		{ review: { status: "approved" } },
	])
		assert.deepEqual(await code({ ...words(sourceId), ...extra }), { code: "invalid_arguments" });
	assert.deepEqual(await code({ ...words(sourceId), summary: "fixture-secret-value" }), { code: "unsafe_content" });
});

test("boundary: the review refuses work that Geowiz did not write", async () => {
	const f = await reviewFixture();
	const changed = (change: (candidate: typeof f.candidate) => void) => {
		const candidate = structuredClone(f.candidate);
		change(candidate);
		return f.workflow.prepare(candidate, f.requester, null);
	};
	try {
		await assert.rejects(
			changed(({ work }) => {
				const depth = work.findings.find(({ id }) => id === "finding.depth.stop");
				assert.ok(depth);
				depth.value = 9999;
			}),
			{ code: "source_fidelity_mismatch" },
		);
		await assert.rejects(
			changed(({ finding }) => {
				finding.summary = "Forty feet of net pay";
				finding.title = "Net pay";
			}),
			{ code: "source_fidelity_mismatch" },
		);
		assert.equal((await f.workflow.prepare(f.candidate, f.requester, null)).state, "awaiting-review");
	} finally {
		f.close();
	}
});

test("a source of the task is confirmed without its text, and only in the revision that the task names", async (t) => {
	const { config } = await workspace(t);
	const service = geologyService(config);
	const [{ id, revision }] = taskFor(config).inputs;
	const found = await call(service, "get_context_source_metadata", { sourceRef: { id, revision } });
	const { sourceArtifact, operation } = found.analysis as { sourceArtifact: { evidence: object }; operation: string };
	assert.deepEqual([sourceArtifact.evidence, operation], [config.sources[0].evidence, "read"]);
	const other = await call(service, "get_context_source_metadata", { sourceRef: { id, revision: "b".repeat(64) } });
	assert.deepEqual(other.blocker, { code: "revision_mismatch" });
});
