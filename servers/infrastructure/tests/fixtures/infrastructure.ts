import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { InfrastructurePacketService } from "../../src/infrastructure-service.js";

const frozen = JSON.parse(fs.readFileSync(new URL("./source-oracles.json", import.meta.url), "utf8"));
export const now = new Date(frozen.fixtureClock);
export const scope = structuredClone(frozen.scope);
export const who: SourcePrincipal = {
	subjectId: "infrastructure-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["infrastructure:read", "infrastructure:review", "infrastructure:record", "source:read"],
};
export const ref = { id: scope.taskId, revision: "r1" };

/** Two pipeline segments in the layout of BSEE's table. The numbers are fictional. */
export const SEGMENTS = `SEGMENT_NUM,ORIG_ID_NAME,DEST_ID_NAME,STATUS_CODE,PPL_SIZE_CODE,PROD_CODE,SEG_LENGTH
99901,A,B,ACT,12,OIL,15209
99902,B,SSTI,OUT,08,GAS,250
`;
const recordUnits = [{ field: "SEG_LENGTH", unit: "ft", origin: "operator-declared" as const }];

type Proposed = {
	questionId: string;
	citations: { evidenceRef: { id: string; revision: string }; sectionId: string; quote: string }[];
};
/** What the employee writes for a complete proposal: which words answer which question. */
export function written({ summary, observations }: { summary: string; observations: Proposed[] }) {
	return {
		summary,
		observations: observations.map(({ questionId, citations: [{ evidenceRef, sectionId, quote }] }) => ({
			questionId,
			evidenceRef,
			sectionId,
			quote,
		})),
	};
}

export function infrastructureFixture({ liveClock = false, taskId = ref.id } = {}) {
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
		summary: "Compare supplied infrastructure constraints and options for separate human review",
		observations: plan.questions.flatMap(
			(q: { id: string; requiredEvidenceRefs: { id: string; revision: string }[] }) =>
				q.requiredEvidenceRefs.map((reference) => {
					const doc = corpus.documents.find(
						(d: { evidenceRef: { id: string; revision: string } }) =>
							d.evidenceRef.id === reference.id && d.evidenceRef.revision === reference.revision,
					);
					const selected = quotes[doc.sections[0].sectionId];
					return {
						observationRef: { id: `observation.${q.id}.${reference.id}`, revision: "r1" },
						questionId: q.id,
						kind: "source_reported",
						statement: selected.quote,
						citations: [selected],
					};
				}),
		),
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
		outcome: "Prepare source-bound infrastructure constraints and options for a separately enrolled planning owner",
		requiredCapabilities: ["infrastructure.packet"],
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
		const record = text === SEGMENTS;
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
			accessNotes: "Operator and enrolled infrastructure reviewer only",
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
		service: new InfrastructurePacketService(options),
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
		addPublicRecord(text = SEGMENTS) {
			texts.set("pipeline-segments", text);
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
