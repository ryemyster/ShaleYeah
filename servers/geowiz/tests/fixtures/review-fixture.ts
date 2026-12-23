import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConnectorRuntime, operatorFileTransport } from "@shaleyeah/connectors";
import type { AutonomyOptions } from "@shaleyeah/sdk";
import { type QualificationInput, ReviewWorkflow, reviewJson } from "../../src/review-workflow.js";
import { installedFormats } from "../../src/source-config.js";
import { sourceConfig } from "./source-config.mjs";

const sampleLog = (requester: Parameters<typeof sourceConfig>[1]) =>
	sourceConfig(new URL("../sample-files/sample.las", import.meta.url).pathname, requester);

export async function reviewFixture(autonomy?: AutonomyOptions, configure = sampleLog) {
	const directory = mkdtempSync(path.join(os.tmpdir(), "geowiz-review-"));
	const records = JSON.parse(readFileSync(new URL("employee-records.json", import.meta.url), "utf8"));
	const requester = {
		subjectId: "employee-run",
		customerId: "operator-demo",
		employeeId: "employee.geologist",
		scopes: ["source:read", "geowiz:review", "geowiz:save"],
	};
	const reviewer = { ...requester, subjectId: "human-owner", scopes: ["geowiz:human-review"] };
	const config = await configure(requester);
	const sources = createConnectorRuntime(config, {
		transports: [operatorFileTransport],
		formats: installedFormats,
		audit: async () => {},
		currentGrant: async () => config.grant,
	});
	const fetched = await sources.fetch(sources.request(config.sources[0].evidence.id), requester);
	const task = { ...records.task, scope: config.scope, inputs: [fetched.artifact.artifact] };
	const policy = {
		version: "0.1.0",
		id: "review.geologist",
		revision: "r1",
		task,
		requester,
		reviewerIds: [reviewer.subjectId],
		operation: "save_finding",
		destination: "private-reviewed-findings",
		expiresAt: config.grant.expiresAt,
		grantTtlSeconds: 600,
		maxPacketBytes: 2_000_000,
		maxRecords: 20,
		requiredGates: ["no-blockers", "evidence-present", "eval-present"],
		allowedUsagePolicies: [fetched.artifact.evidence.usagePolicy],
		contextPolicy: records.context.contextPolicy,
		retentionPolicy: records.context.retention.policy,
		revoked: false,
	};
	const candidate = {
		work: {
			...records.work,
			scope: config.scope,
			inputs: task.inputs,
			evidence: [fetched.artifact.evidence],
			blockers: [],
			review: { status: "unreviewed", decisionRefs: [] },
		},
		context: {
			...records.context,
			scope: config.scope,
			selectedEvidence: [fetched.artifact.evidence],
			workingArtifactRefs: [],
			sharedKnowledge: [],
			assembledAt: new Date().toISOString(),
			retention: { ...records.context.retention, expiresAt: config.grant.expiresAt },
			blockers: [],
		},
		evaluations: [
			{ id: "eval.geologist", revision: "r1", failures: ["domain accuracy is not qualified"], result: "reported" },
		],
		finding: {
			findingType: "formation",
			title: "Observed LAS",
			summary: "Review actual inputs and stated assumptions",
			confidence: 0.1,
			dataSource: fetched.artifact.evidence.id,
		},
	};
	let now = Date.now();
	let fail: string | undefined;
	const options = {
		// Explicit trusted offline verifier double; real producer/CLI qualification is tested separately.
		qualificationGuard: async (input: QualificationInput) => ({
			schemaVersion: "0.1.0",
			kind: "qualification-decision",
			status: "passed",
			promotionAllowed: true,
			qualification: input.qualification,
			codeRevision: "a".repeat(40),
			profileHash: "b".repeat(64),
			policyHash: "c".repeat(64),
			expiresAt: policy.expiresAt,
			promotionBinding: {
				packetDigest: input.packetDigest,
				workHash: createHash("sha256").update(reviewJson(input.workProduct)).digest("hex"),
				scope: input.workProduct.scope,
				taskRevision: input.workProduct.taskRevision,
				productRef: { id: input.workProduct.artifact.id, revision: input.workProduct.artifact.revision },
				reportHash: "d".repeat(64),
			},
		}),
		sources,
		currentPolicy: async () => structuredClone(policy),
		contentGuard: async (text: string) => !text.includes("fixture-secret-value"),
		clock: () => new Date(now),
		beforeCommit: (stage: string) => {
			if (fail === stage) throw new Error("simulated interruption");
		},
		autonomy,
	};
	const workflow = new ReviewWorkflow(directory, options);
	return {
		directory,
		requester,
		reviewer,
		config,
		policy,
		candidate,
		options,
		workflow,
		advance: (seconds: number) => {
			now += seconds * 1000;
		},
		failAt: (stage?: string) => {
			fail = stage;
		},
		close: () => {
			workflow.close();
			rmSync(directory, { recursive: true, force: true });
		},
	};
}
