import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { ResearchPacketService } from "../../src/research-service.js";

const frozen = JSON.parse(fs.readFileSync(new URL("./source-oracles.json", import.meta.url), "utf8"));
export const now = new Date("2026-11-29T12:00:00Z");
export const scope = frozen.scope;
export const who: SourcePrincipal = {
	subjectId: "research-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["research:read", "research:review", "research:record", "source:read"],
};
// Written out, because a security scan takes an ID read from a file and used in a web address for a leak.
export const ref = { id: "task.research-alpha", revision: "r1" };
assert.equal(scope.taskId, ref.id);

/** A document in the layout that the import writes. Its number and its words are fictional. */
export const PUBLISHED = {
	version: "0.1.0",
	id: "federal-register.2026-99999",
	revision: "2026-11-17",
	publisher: "Interior Department; Ocean Energy Management Bureau",
	sourceClass: "public-reference",
	sourceUri: "https://www.federalregister.gov/documents/2026/11/17/2026-99999/synthetic-notice",
	publishedAt: "2026-11-17T00:00:00Z",
	dataAsOf: null,
	retrievedAt: "2026-11-29T10:00:00Z",
	sections: [
		{ id: "title", text: "Synthetic Notice of Lease Sale" },
		{ id: "abstract", text: "The Bureau will open bids for a synthetic lease sale on December 9, 2026." },
	],
};

interface Quoted {
	documentRef: { id: string; revision: string };
	sectionId: string;
	quote: string;
	occurrence?: number;
}
interface Proposal {
	summary: string;
	findings: { questionId: string; citation: Quoted }[];
	interpretation: { text: string; documentIds: string[] } | null;
}
/** What the employee writes for a complete proposal: words, and which question they answer. */
export function written({ summary, findings, interpretation }: Proposal) {
	return {
		summary,
		findings: findings.map(({ questionId, citation: { documentRef, sectionId, quote, occurrence } }) => ({
			questionId,
			documentRef,
			sectionId,
			quote,
			...(occurrence === undefined ? {} : { occurrence }),
		})),
		interpretation: interpretation && { text: interpretation.text, documentIds: interpretation.documentIds },
	};
}

export function researchFixture({ liveClock = false, taskId = ref.id } = {}) {
	const taskScope = { ...scope, taskId };
	const { plan, documents, policy: calculationPolicy } = structuredClone(frozen);
	const corpus = { version: "0.1.0", documents };
	let clock = () => (liveClock ? new Date() : now);
	const observedAt = clock().toISOString();
	const texts = new Map<string, string>([
		["plan", JSON.stringify(plan)],
		["corpus", JSON.stringify(corpus)],
		["policy", JSON.stringify(calculationPolicy)],
	]);
	const quotes = frozen.independentWitnesses
		.slice(0, 2)
		.map(
			(w: {
				documentId: string;
				sectionId: string;
				quote: string;
				startByte: number;
				endByte: number;
				normalizedTextSha256: string;
			}) => ({
				documentRef: { id: w.documentId, revision: "r1" },
				sectionId: w.sectionId,
				quote: w.quote,
				startByte: w.startByte,
				endByte: w.endByte,
				normalizedTextSha256: w.normalizedTextSha256,
			}),
		);
	const proposal = {
		version: "0.1.0",
		summary: "Source-reported activity requires relevance review",
		interpretation: null,
		findings: quotes.map((citation: (typeof quotes)[number], index: number) => ({
			id: `finding.${index}`,
			questionId: "q.activity",
			subject: "Acme",
			statement: citation.quote,
			citation,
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
		outcome:
			"Prepare attributed source reports, coverage and unresolved disagreements for a separately enrolled research owner",
		requiredCapabilities: ["research.packet"],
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
		const source = validateSourceContract({
			contractVersion: "0.2.0",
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
			format: "json",
			parserRef: { id: "json-shape", version: "0.1.0" },
			jurisdiction: "fixture-only",
			units: [],
			byteLength: bytes.byteLength,
			accessNotes: "Operator and enrolled research reviewer only",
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
		service: new ResearchPacketService(options),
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
		/** The import wrote one more file of documents, and the plan may use what is in it. */
		addPublication(document: object = PUBLISHED) {
			plan.optionalDocumentIds = [PUBLISHED.id];
			texts.set("plan", JSON.stringify(plan));
			texts.set("publications", JSON.stringify({ version: "0.1.0", documents: [document] }));
			bind();
		},
		/** Nothing is left for a person: a policy may cover the packet. */
		settle(knownDisagreements: object[] = []) {
			plan.knownDisagreements = knownDisagreements;
			texts.set("plan", JSON.stringify(plan));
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
