import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { draftedWork, type SharedWork, workSha256 } from "@shaleyeah/sdk";
import { ReportError } from "../../src/report.js";
import { ReportService } from "../../src/report-service.js";

export const now = new Date("2026-12-28T12:00:00.000Z");
const DAY = "2026-12-28T00:00:00.000Z";
export const scope = {
	customerId: "operator-fixture",
	assetId: "well-1",
	taskId: "task.report",
	employeeId: "reporter",
};
export const who: SourcePrincipal = {
	subjectId: "report-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["reporter:read", "reporter:review", "reporter:release", "source:read"],
};
export const ref = { id: scope.taskId, revision: "r1" };
const usagePolicy = { id: "policy.operator-data", version: "r1" };
const task = (id: string, employeeId: string, outcome: string): TaskAssignment => ({
	contractVersion: "0.1.0",
	kind: "task-assignment",
	id,
	revision: "r1",
	scope: { ...scope, taskId: id, employeeId },
	outcome,
	requiredCapabilities: ["report.assemble"],
	inputs: [],
	constraints: ["No publication, certification or investment decision"],
	status: "assigned",
	workProductRefs: [],
	reviewDecisionRefs: [],
});

/** Work of another employee, as its reviewer shares it. The values are made up. */
export function sharedWork(employeeId: string, findings: object[], change: Partial<SharedWork> = {}): SharedWork {
	const origin = task(`task.${employeeId}`, employeeId, `Work of the ${employeeId}`);
	const hash = "1".repeat(64);
	origin.inputs = [{ id: "evidence.source", revision: hash, uri: `urn:sha256:${hash}` }];
	const evidence = {
		id: "evidence.source",
		uri: `urn:operator:${employeeId}`,
		hash: { algorithm: "sha256" as const, value: hash },
		revision: hash,
		asOf: "2026-12-01T00:00:00Z",
		accessClassification: "restricted" as const,
		usagePolicy,
	};
	const assumptions = [
		{ id: "assumption.price", statement: "The price stays as it is", evidenceIds: ["evidence.source"] },
	];
	const draft = draftedWork({
		subject: employeeId,
		task: origin,
		revision: "r1",
		evidence: [evidence],
		findings,
		assumptions,
		uncertainty: `The ${employeeId} depends on one source`,
		confidence: 0,
		blockers: [],
	});
	const same = { scope: origin.scope, taskRevision: origin.revision, contractVersion: "0.1.0" as const };
	const policy = { id: `review.${employeeId}`, version: "r1" };
	const decisionRef = { id: `decision.${employeeId}`, revision: "r1" };
	const work: SharedWork["work"] = {
		...draft,
		status: "final",
		review: { status: "approved", decisionRefs: [decisionRef] },
	};
	// Copied, so that a test can change one record without the others.
	return structuredClone({
		version: "0.1.0",
		kind: "shared-work",
		recipient: { customerId: scope.customerId, employeeId: scope.employeeId },
		sharedAt: "2026-12-20T00:00:00Z",
		approvedBy: "person",
		task: origin,
		work,
		workSha256: workSha256(work),
		request: {
			...same,
			kind: "review-request",
			id: `request.${employeeId}`,
			revision: "r1",
			productRef: draft.artifact,
			reviewerPolicy: policy,
			requestedDecision: "Keep this private work",
			createdAt: "2026-12-19T00:00:00Z",
		},
		decision: {
			...same,
			kind: "review-decision",
			...decisionRef,
			requestRef: { id: `request.${employeeId}`, revision: "r1" },
			productRef: draft.artifact,
			decision: "approve",
			reviewer: { principalId: `reviewer.${employeeId}`, authorityPolicy: policy },
			reason: "Checked against the source",
			decidedAt: "2026-12-19T12:00:00Z",
			auditRef: { id: `audit.${employeeId}`, revision: "r1" },
		},
		...change,
	});
}
/** What the `share` command of the Reservoir server wrote about a real Colorado well. The monthly volumes are the ones
 * that the state published, and the forecast is the server's. The review was a test: no engineer judged the forecast. */
export const sharedForecast = (): SharedWork =>
	JSON.parse(readFileSync(new URL("./shared-forecast.json", import.meta.url), "utf8"));
export const measured = (id: string, value: number | string, unit: string) => ({
	id,
	basis: "measured",
	value,
	unit,
	evidenceIds: ["evidence.source"],
	assumptionIds: [],
});
export const assumed = (id: string, value: number, unit: string) => ({
	id,
	basis: "assumed",
	value,
	unit,
	evidenceIds: [],
	assumptionIds: ["assumption.price"],
});
export const unknown = (id: string, reason: string) => ({
	id,
	basis: "unknown",
	value: null,
	unit: "fraction",
	reason,
	evidenceIds: [],
	assumptionIds: [],
});

/** What a geologist and an economist gave to the Reporter, and what the owner of the report asks for. With `publicRecord`
 * there is also the forecast from published volumes, and a value that the geologist does not know. */
export function reportFixture({ liveClock = false, taskId = ref.id, publicRecord = false } = {}) {
	const noPorosity = unknown("finding.porosity", "No log of this interval was supplied");
	const depths = [measured("finding.net-pay", 0, "ft"), measured("finding.depth", 9850, "ft")];
	const forecast = sharedForecast();
	const requirements = {
		version: "0.1.0",
		audience: "Asset owner",
		purpose: "Decide what to look at next",
		templateId: "private-review-v1",
		disclosures: ["Synthetic data. No reserves are certified"],
		maxEvidenceAgeDays: liveClock ? 3650 : 365,
	};
	const works = {
		geology: sharedWork("geologist", publicRecord ? [...depths, noPorosity] : depths),
		economics: sharedWork("economist", [assumed("finding.irr", 0.12, "fraction")]),
		// The hash again, because a rehearsal gives the customer another name.
		...(publicRecord && { reservoir: { ...forecast, workSha256: workSha256(forecast.work) } }),
	} as Record<string, SharedWork>;
	const texts = new Map<string, string>();
	const unreadable = new Map<string, string>();
	let operations: ("read" | "export")[] = ["read", "export"];
	let guard = async (_text: string) => true;
	let clock = () => (liveClock ? new Date() : now);
	const own = task(taskId, scope.employeeId, "Assemble a private report from reviewed work");
	const artifactOf = (key: string): ArtifactRef => {
		const hash = createHash("sha256").update(texts.get(key)!).digest("hex");
		return { id: `evidence.${key}`, revision: hash, uri: `urn:sha256:${hash}` };
	};
	const current = { task: own, requirementsSourceRef: ref };
	/** The operator approved these files as they are now. */
	function bind() {
		texts.clear();
		texts.set("requirements", JSON.stringify(requirements));
		for (const [key, work] of Object.entries(works)) texts.set(key, JSON.stringify(work));
		own.inputs = [...texts.keys()].map(artifactOf);
		const { id, revision } = artifactOf("requirements");
		current.requirementsSourceRef = { id, revision };
	}
	bind();
	function fetched(id: string): FetchedSource {
		const key = id.replace(/^evidence[.]/, "");
		const text = texts.get(key);
		if (text === undefined) throw new ReportError("source_unavailable");
		const bytes = Buffer.from(text);
		const artifact = artifactOf(key);
		const observedAt = clock().toISOString();
		const source = validateSourceContract({
			contractVersion: "0.2.0",
			kind: "source-artifact",
			scope: own.scope,
			taskRevision: own.revision,
			artifact,
			evidence: {
				id,
				revision: artifact.revision,
				uri: `urn:operator:${key}`,
				hash: { algorithm: "sha256", value: artifact.revision },
				asOf: liveClock ? observedAt : DAY,
				accessClassification: "restricted",
				usagePolicy,
			},
			connectorRef: { id: "connector.operator", revision: "r1" },
			adapterRef: { id: "operator-file", version: "0.1.0" },
			sourceKind: "operator-file",
			retrievedAt: observedAt,
			format: "json",
			parserRef: { id: "json-shape", version: "0.1.0" },
			jurisdiction: "fixture-only",
			units: [],
			byteLength: bytes.byteLength,
			accessNotes: "Operator and enrolled report owner only",
			licenseNotes: "Synthetic fixture",
			revisionOrigin: "operator-declared",
		});
		if (source.kind !== "source-artifact") throw new Error("invalid_fixture");
		return { bytes, artifact: source };
	}
	const options = {
		current: async () => ({
			...current,
			authorityRevision: createHash("sha256")
				.update(JSON.stringify({ operations, unreadable: [...unreadable] }))
				.digest("hex"),
		}),
		fetchSource: async (
			reference: { id: string; revision: string },
			principal: SourcePrincipal,
			operation: "read" | "export",
		) => {
			assert.deepEqual(principal, who);
			if (!operations.includes(operation)) throw new ReportError("source_use_denied");
			const code = unreadable.get(reference.id);
			if (code) throw new ReportError(code);
			return fetched(reference.id);
		},
		contentGuard: (text: string) => guard(text),
		maxSourceAgeSeconds: 86_400,
		clock: () => clock(),
	};
	/** What the employee writes. */
	const proposal = {
		summary: "The well shows no net pay, at a depth of 9850 ft. The return of 12% rests on one assumption.",
		highlights: [
			{ sourceId: "evidence.geology", findingId: "finding.net-pay" },
			{ sourceId: "evidence.economics", findingId: "finding.irr" },
		],
	};
	return {
		service: new ReportService(options),
		options,
		current,
		requirements,
		works,
		proposal,
		texts,
		bind,
		fetched,
		/** The connector answers with this refusal from now on. */
		refuse: (key: string, code: string) => unreadable.set(`evidence.${key}`, code),
		restore: () => unreadable.clear(),
		setGuard: (value: typeof guard) => {
			guard = value;
		},
		setClock: (value: typeof clock) => {
			clock = value;
		},
		setOperations: (value: typeof operations) => {
			operations = value;
		},
	};
}
export type ReportFixture = ReturnType<typeof reportFixture>;
