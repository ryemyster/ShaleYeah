import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { DevelopmentPacketService } from "../../src/development-service.js";

const frozen = JSON.parse(fs.readFileSync(new URL("./source-oracles.json", import.meta.url), "utf8"));
export const now = new Date("2026-11-24T00:00:00Z");
export const scope = {
	customerId: "operator-fixture",
	assetId: "asset-fixture",
	taskId: "task.development",
	employeeId: "employee.development-planner",
};
export const who: SourcePrincipal = {
	subjectId: "development-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["development:read", "development:review", "development:record", "source:read"],
};
export const ref = { id: scope.taskId, revision: "r1" };

/** Two offshore plans in the layout of BSEE's plan submittals. The numbers are fictional. */
export const APPROVALS = `PLAN_CTRL_CD,PLAN_CTRL_NUM,PLAN_SUB_CODE,PLAN_SUB_RECV_DT,DEEMED_SUBMITTED_DATE,PLAN_FNL_ACTN_CD,PLAN_FNL_ACTN_DT
N,99901,I,12/22/2021,,A,2/18/2022
N,99902,I,1/10/2022,2/1/2022,A,3/4/2022
`;
const recordUnits = [];

type Proposed = {
	questionId: string;
	kind: string;
	statement: string;
	citations: { evidenceRef: { id: string; revision: string }; sectionId: string; quote: string }[];
};
/** What the employee writes for a complete proposal: no identities, no bytes and no hashes. */
export function written({ summary, observations }: { summary: string; observations: Proposed[] }) {
	return {
		summary,
		observations: observations.map(({ questionId, kind, statement, citations }) => ({
			questionId,
			kind,
			statement,
			citations: citations.map(({ evidenceRef, sectionId, quote }) => ({ evidenceRef, sectionId, quote })),
		})),
	};
}

export function developmentFixture({ liveClock = false, taskId = ref.id } = {}) {
	const taskScope = { ...scope, taskId };
	const { plan, corpus, policy: calculationPolicy } = structuredClone(frozen);
	let clock = () => (liveClock ? new Date() : now);
	const observedAt = clock().toISOString();
	const texts = new Map<string, string>([
		["plan", JSON.stringify(plan)],
		["corpus", JSON.stringify(corpus)],
		["policy", JSON.stringify(calculationPolicy)],
	]);
	const quote = (index: number, sectionId: string) => {
		const doc = corpus.documents[index],
			section = doc.sections.find((s: { sectionId: string }) => s.sectionId === sectionId);
		const bytes = Buffer.from(section.text, "utf8");
		return {
			evidenceRef: structuredClone(doc.evidenceRef),
			sectionId,
			startByte: 0,
			endByte: bytes.byteLength,
			quote: section.text,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		};
	};
	const quotes = Object.fromEntries(
		corpus.documents.map((doc: { sections: { sectionId: string }[] }, index: number) => [
			doc.sections[0].sectionId,
			quote(index, doc.sections[0].sectionId),
		]),
	);
	const proposal = {
		version: "0.1.0",
		summary: "Constrained supplied development alternatives and attributed progress for owner review",
		observations: plan.questions.map((q: { id: string }) => ({
			observationRef: { id: `observation.${q.id}`, revision: "r1" },
			questionId: q.id,
			kind: "question",
			statement:
				"Review supplied scheduling, resource, cost and reported-status assumptions; no adopted plan or execution authority.",
			citations: Object.values(quotes),
		})),
	};
	const revoked = new Set<string>();
	let operations: ("read" | "export")[] = ["read", "export"];
	let guard = async (_text: string) => true;
	const task: TaskAssignment = {
		contractVersion: "0.1.0",
		kind: "task-assignment",
		id: taskId,
		revision: ref.revision,
		scope: taskScope,
		outcome: "Prepare constrained development alternatives and reported progress for a separately enrolled asset owner",
		requiredCapabilities: ["development.packet"],
		inputs: [],
		constraints: ["No field execution, funding, vendor or regulatory authority"],
		status: "assigned",
		workProductRefs: [],
		reviewDecisionRefs: [],
	};
	const reference = (key: string): ArtifactRef => {
		const hash = createHash("sha256").update(texts.get(key)!).digest("hex");
		return { id: `evidence.${key}`, revision: hash, uri: `urn:sha256:${hash}` };
	};
	const current = { task, planSourceRef: ref, corpusSourceRef: ref, policySourceRef: ref };
	function bind() {
		task.inputs = [...texts.keys()].map(reference);
		for (const key of ["plan", "corpus", "policy"] as const)
			current[`${key}SourceRef`] = { id: reference(key).id, revision: reference(key).revision };
	}
	bind();
	function fetched(id: string): FetchedSource {
		const key = id.replace(/^evidence[.]/, ""),
			text = texts.get(key);
		if (text === undefined) throw new Error("source_unavailable");
		const bytes = Buffer.from(text),
			artifact = reference(key);
		const record = text === APPROVALS;
		const source = validateSourceContract({
			contractVersion: record ? "0.1.0" : "0.2.0",
			kind: "source-artifact",
			scope: taskScope,
			taskRevision: task.revision,
			artifact,
			evidence: {
				id,
				revision: artifact.revision,
				uri: `urn:operator:${key}`,
				hash: { algorithm: "sha256", value: artifact.revision },
				asOf: observedAt,
				accessClassification: "restricted",
				usagePolicy: { id: "policy.operator-data", version: "r1" },
			},
			connectorRef: { id: "connector.operator", revision: "r1" },
			adapterRef: { id: "operator-file", version: "0.1.0" },
			sourceKind: "operator-file",
			retrievedAt: observedAt,
			format: record ? "csv" : "json",
			parserRef: record ? { id: "csv-parse", version: "7.0.3" } : { id: "json-shape", version: "0.1.0" },
			jurisdiction: "fixture-only",
			units: record ? recordUnits : [],
			byteLength: bytes.byteLength,
			accessNotes: "Operator and enrolled development reviewer only",
			licenseNotes: "Synthetic fixture",
			revisionOrigin: "operator-declared",
		});
		if (source.kind !== "source-artifact") throw new Error("invalid_fixture");
		return { bytes, artifact: source };
	}
	const fetchSource = async (
		reference: { id: string; revision: string },
		principal: SourcePrincipal,
		operation: "read" | "export",
	) => {
		assert.deepEqual(principal, who);
		if (!operations.includes(operation)) throw new Error("source_use_denied");
		if (revoked.has(reference.id)) throw new Error("source_unavailable");
		return fetched(reference.id);
	};
	const options = {
		current: async () => ({
			...current,
			authorityRevision: createHash("sha256")
				.update(JSON.stringify({ revoked: [...revoked], operations, inputs: [...texts] }))
				.digest("hex"),
		}),
		fetchSource,
		contentGuard: (text: string) => guard(text),
		maxSourceAgeSeconds: 86400,
		clock: () => clock(),
	};
	return {
		service: new DevelopmentPacketService(options),
		options,
		current,
		plan,
		corpus,
		calculationPolicy,
		proposal,
		texts,
		bind,
		fetched,
		fetchSource,
		/** The operator also supplies an agency's table. */
		addPublicRecord(text = APPROVALS) {
			texts.set("plan-approvals", text);
			bind();
		},
		quotes,
		revoke: (id = "evidence.corpus") => revoked.add(id),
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
