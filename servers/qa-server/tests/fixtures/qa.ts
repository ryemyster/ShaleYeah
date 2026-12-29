import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type SourceUnit, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { QAError } from "../../src/qa-error.js";
import { QAService } from "../../src/qa-service.js";
import { QAResultStore } from "../../src/qa-store.js";

export const now = new Date("2026-12-28T12:00:00.000Z");
export const scope = {
	customerId: "operator-fixture",
	assetId: "well-1",
	taskId: "task.qa",
	employeeId: "quality-assurance",
};
export const who: SourcePrincipal = {
	subjectId: "qa-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["qa:read", "qa:review", "qa:record", "source:read"],
};
export const ref = { id: scope.taskId, revision: "r1" };
const DAY = "2026-12-28T00:00:00.000Z";

export const row = (id: string, fields: Record<string, object>) => ({
	id,
	assetId: scope.assetId,
	wellId: "wellbore.1",
	period: "2026-12",
	asOf: DAY,
	fields,
});
const common = { revision: "r1", version: "1", repairOwner: "data-owner", applicable: true };
/** What the operator says about its own list of wells, and about the table that an agency publishes. The wells are
 * fictional, and the columns of the public table are those of BSEE. */
export const WELLS = {
	text: "API,TD_FT,AS_OF\n608111111111,24010,2026-12-28\n608122222222,,2026-12-28\n",
	units: [{ field: "TD_FT", unit: "ft", origin: "operator-declared" }] as SourceUnit[],
	mapping: {
		sourceId: "evidence.wells",
		columns: {
			assetId: { constant: "well-1" },
			wellId: { column: "API" },
			period: { constant: "current" },
			asOf: { column: "AS_OF" },
		},
		fields: { totalDepth: { column: "TD_FT", basis: "measured" } },
	},
};
export const PUBLISHED = {
	text: "API_WELL_NUMBER,BH_TOTAL_MD\n608111111111,24100\n608122222222,18500\n",
	units: [{ field: "BH_TOTAL_MD", unit: "ft", origin: "operator-declared" }] as SourceUnit[],
	mapping: {
		sourceId: "evidence.public-wells",
		columns: {
			assetId: { constant: "well-1" },
			wellId: { column: "API_WELL_NUMBER" },
			period: { constant: "current" },
		},
		fields: { totalDepth: { column: "BH_TOTAL_MD", basis: "measured" } },
	},
};
export const depthRule = {
	...common,
	id: "rule.depth",
	type: "correctness",
	sourceId: "evidence.wells",
	severity: "major",
	field: "totalDepth",
	referenceSourceId: "evidence.public-wells",
	tolerance: 25,
};

/** What the employee writes: everything of a proposal but the time that it may last. */
export const written = ({ proposal: { action, reason, repairOwner } }: QAFixture["proposal"]) => ({
	action,
	reason,
	repairOwner,
});
export type QAFixture = ReturnType<typeof qaFixture>;

/** Three approved rules on one file, of which the check of the units fails. */
export function qaFixture({ liveClock = false, taskId = ref.id } = {}) {
	const taskScope = { ...scope, taskId };
	const netPay = { value: 0, unit: "ft", basis: "measured" };
	const data = { schemaVersion: "0.1.0", kind: "normalized-qa-data", rows: [row("row.1", { netPay })] };
	const reference = structuredClone(data);
	const input = { ...common, sourceId: "evidence.input", severity: "major" };
	const profile = {
		schemaVersion: "0.1.0",
		id: "rules.normalized",
		revision: "r1",
		rules: [
			{ ...input, id: "rule.complete", type: "completeness", field: "netPay" },
			{ ...input, id: "rule.units", type: "units", field: "netPay", expectedUnit: "m" },
			{
				...input,
				id: "rule.reference",
				type: "correctness",
				field: "netPay",
				referenceSourceId: "evidence.reference",
				tolerance: 0,
			},
		] as Record<string, unknown>[],
		sources: [] as object[],
	};
	const dispositionPolicy = {
		version: "0.1.0",
		id: "policy.dispositions",
		revision: "r1",
		allowedActions: ["request_repair", "defer", "accept_exception"],
		repairOwners: ["data-owner"],
		maxTtlSeconds: 1800,
		allowCriticalExceptions: false,
	};
	let clock = () => (liveClock ? new Date() : now);
	const texts = new Map<string, string>();
	const units = new Map<string, SourceUnit[]>();
	const unreadable = new Map<string, string>();
	let operations: ("read" | "export")[] = ["read", "export"];
	let guard = async (_text: string) => true;
	const task: TaskAssignment = {
		contractVersion: "0.1.0",
		kind: "task-assignment",
		id: taskId,
		revision: ref.revision,
		scope: taskScope,
		outcome: "Check the supplied data with the approved rules, and propose what to do about each defect",
		requiredCapabilities: ["quality.check"],
		inputs: [],
		constraints: ["No source correction, certification or release"],
		status: "assigned",
		workProductRefs: [],
		reviewDecisionRefs: [],
	};
	const artifactOf = (key: string): ArtifactRef => {
		const hash = createHash("sha256").update(texts.get(key)!).digest("hex");
		return { id: `evidence.${key}`, revision: hash, uri: `urn:sha256:${hash}` };
	};
	const current = { task, profileSourceRef: ref, policySourceRef: ref };
	/** The operator approved these files as they are now. */
	function bind() {
		texts.set("rules", JSON.stringify(profile));
		texts.set("policy", JSON.stringify(dispositionPolicy));
		texts.set("input", JSON.stringify(data));
		texts.set("reference", JSON.stringify(reference));
		task.inputs = [...texts.keys()].map(artifactOf);
		const named = (key: string) => ({ id: artifactOf(key).id, revision: artifactOf(key).revision });
		current.profileSourceRef = named("rules");
		current.policySourceRef = named("policy");
	}
	bind();
	function fetched(id: string): FetchedSource {
		const key = id.replace(/^evidence[.]/, "");
		const text = texts.get(key);
		if (text === undefined) throw new QAError("source_unavailable");
		const bytes = Buffer.from(text);
		const artifact = artifactOf(key);
		const isTable = units.has(key);
		const observedAt = clock().toISOString();
		const source = validateSourceContract({
			contractVersion: isTable ? "0.1.0" : "0.2.0",
			kind: "source-artifact",
			scope: taskScope,
			taskRevision: task.revision,
			artifact,
			evidence: {
				id,
				revision: artifact.revision,
				uri: `urn:operator:${key}`,
				hash: { algorithm: "sha256", value: artifact.revision },
				asOf: liveClock ? observedAt : DAY,
				accessClassification: "restricted",
				usagePolicy: { id: "policy.operator-data", version: "r1" },
			},
			connectorRef: { id: "connector.operator", revision: "r1" },
			adapterRef: { id: "operator-file", version: "0.1.0" },
			sourceKind: "operator-file",
			retrievedAt: observedAt,
			format: isTable ? "csv" : "json",
			parserRef: isTable ? { id: "csv-parse", version: "7.0.3" } : { id: "json-shape", version: "0.1.0" },
			jurisdiction: "fixture-only",
			units: units.get(key) ?? [],
			byteLength: bytes.byteLength,
			accessNotes: "Operator and enrolled data owner only",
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
		if (!operations.includes(operation)) throw new QAError("source_use_denied");
		const code = unreadable.get(reference.id);
		if (code) throw new QAError(code);
		return fetched(reference.id);
	};
	const directory = mkdtempSync(path.join(os.tmpdir(), "qa-results-"));
	const store = new QAResultStore(directory, { clock: () => clock() });
	const options = {
		store,
		retentionSeconds: 3600,
		current: async () => ({
			...current,
			authorityRevision: createHash("sha256")
				.update(JSON.stringify({ operations, denied: [...unreadable].filter(([, code]) => code === "access_denied") }))
				.digest("hex"),
		}),
		fetchSource,
		contentGuard: (text: string) => guard(text),
		maxSourceAgeSeconds: 604_800,
		clock: () => clock(),
	};
	const proposal = {
		/** Without a reference it is the newest result. */
		resultRef: undefined,
		proposal: {
			action: "accept_exception",
			reason: "The producing owner confirmed that the file is in feet",
			repairOwner: "data-owner",
			expiresAt: "2026-12-28T12:30:00.000Z",
		},
	};
	return {
		service: new QAService(options),
		options,
		store,
		current,
		data,
		reference,
		profile,
		dispositionPolicy,
		proposal,
		texts,
		units,
		bind,
		fetched,
		/** A table, with what the rules say about its columns. */
		addTable({ text, units: declared, mapping }: typeof WELLS | typeof PUBLISHED) {
			const key = mapping.sourceId.replace("evidence.", "");
			texts.set(key, text);
			units.set(key, declared);
			profile.sources.push(mapping);
			bind();
		},
		/** Nothing is left for a person: a policy may cover the disposition. */
		settle() {
			proposal.proposal.action = "request_repair";
		},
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
		close: () => {
			store.close();
			rmSync(directory, { recursive: true, force: true });
		},
	};
}
