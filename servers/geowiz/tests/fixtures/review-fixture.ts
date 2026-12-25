import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { type AutonomyOptions, type QualificationInput, reviewJson } from "@shaleyeah/sdk";
import { ReviewWorkflow } from "../../src/review-workflow.js";
import { geologyService, taskFor } from "./geology-service.js";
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
	const config: AnyConnectorConfiguration = await configure(requester);
	const task = taskFor(config);
	const contentGuard = async (text: string) => !text.includes("fixture-secret-value");
	const service = geologyService(config, { task, contentGuard });
	const [{ evidence }] = config.sources;
	/** What the Geologist submits: its own words, and the work that Geowiz wrote for them. */
	const draft = async (revision: string, words: object = {}) => {
		const finding = {
			findingType: "formation",
			title: "Observed LAS",
			summary: "Review actual inputs and stated assumptions",
			confidence: 0.1,
			dataSource: evidence.id,
			assumptions: [],
			uncertainty: "Nobody has reviewed the log yet",
			...words,
		};
		return service.draft({ id: task.id, revision: task.revision }, finding, revision, requester);
	};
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
		allowedUsagePolicies: [evidence.usagePolicy],
		contextPolicy: records.context.contextPolicy,
		retentionPolicy: records.context.retention.policy,
		revoked: false,
	};
	const candidateFor = async (revision: string, words: object = {}) => {
		const { work, finding } = await draft(revision, words);
		return {
			work,
			context: {
				...records.context,
				scope: config.scope,
				selectedEvidence: work.evidence,
				workingArtifactRefs: [work.artifact],
				sharedKnowledge: [],
				assembledAt: new Date().toISOString(),
				retention: { ...records.context.retention, expiresAt: config.grant.expiresAt },
				blockers: [],
			},
			evaluations: [
				{ id: "eval.geologist", revision: "r1", failures: ["domain accuracy is not qualified"], result: "reported" },
			],
			finding,
		};
	};
	const candidate = await candidateFor("r1");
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
		service,
		currentPolicy: async () => structuredClone(policy),
		contentGuard,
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
		candidateFor,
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
