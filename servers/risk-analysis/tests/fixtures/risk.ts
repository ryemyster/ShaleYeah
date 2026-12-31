import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type ArtifactRef, type TaskAssignment, validateSourceContract } from "@shaleyeah/contracts";
import { RiskAssessmentService } from "../../src/risk-service.js";
import { jointRiskFixture } from "./joint-risk.js";
import * as pad from "./pad-risks.js";

export const now = new Date("2026-01-02T12:00:00Z");
export const scope = {
	customerId: "operator-fixture",
	assetId: "asset-fixture",
	taskId: "task.risk",
	employeeId: "employee.risk-analyst",
};
export const who: SourcePrincipal = {
	subjectId: "risk-run",
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: ["risk:read", "risk:review", "risk:assess", "source:read"],
};
export const ref = { id: scope.taskId, revision: "r1" };
/** Earthquakes in the layout of the USGS catalog. The events are synthetic. */
export const EVENTS = `time,latitude,longitude,depth,mag,magType,id,place,type,status
2021-07-05T08:07:46.167Z,40.4401,-104.655,5.87,2.3,ml,us1,"4 km ENE of Greeley, Colorado",earthquake,reviewed
2025-06-13T12:08:20.700Z,40.0059,-104.9794,8.937,2.7,ml,us2,"7 km SE of Erie, Colorado",earthquake,reviewed
`;
const eventUnits = [
	{ field: "mag", unit: "magnitude", origin: "operator-declared" as const },
	{ field: "depth", unit: "km", origin: "operator-declared" as const },
];

export function riskFixture(name = "dependent") {
	const { register, policy, model } = jointRiskFixture(name);
	const alternative = structuredClone(model);
	alternative.modelRef = { id: "joint.stress", revision: "r1" };
	for (const state of alternative.states) state.residualLoss *= 2;
	const scenarios = { version: "0.1.0", models: [model, alternative] };
	const texts = new Map([
		["register", JSON.stringify(register)],
		["policy", JSON.stringify(policy)],
		["scenarios", JSON.stringify(scenarios)],
	]);
	const revoked = new Set<string>();
	let guard = async (_text: string) => true;
	let clock = () => now;
	const task: TaskAssignment = {
		contractVersion: "0.1.0",
		kind: "task-assignment",
		id: ref.id,
		revision: ref.revision,
		scope,
		outcome: "Appraise declared source-bound joint risk scenarios for the human owner",
		requiredCapabilities: ["risk.assess"],
		inputs: [],
		constraints: ["No self-approved residual risk or capital commitment"],
		status: "assigned",
		workProductRefs: [],
		reviewDecisionRefs: [],
	};
	const reference = (key: string): ArtifactRef => {
		const hash = createHash("sha256").update(texts.get(key)!).digest("hex");
		return { id: `evidence.${key}`, revision: hash, uri: `urn:sha256:${hash}` };
	};
	const current = { task, registerSourceRef: ref, policySourceRef: ref, scenariosSourceRef: ref };
	function bind() {
		current.task.inputs = [...texts.keys()].map(reference);
		for (const key of ["register", "policy", "scenarios"] as const)
			current[`${key}SourceRef`] = { id: reference(key).id, revision: reference(key).revision };
	}
	bind();
	function fetched(id: string): FetchedSource {
		const key = id.replace(/^evidence\./, ""),
			text = texts.get(key);
		if (text === undefined) throw new Error("source_unavailable");
		const bytes = Buffer.from(text),
			artifact = reference(key);
		const events = text === EVENTS;
		const source = validateSourceContract({
			contractVersion: events ? "0.1.0" : "0.2.0",
			kind: "source-artifact",
			scope,
			taskRevision: task.revision,
			artifact,
			evidence: {
				id,
				revision: artifact.revision,
				uri: `urn:operator:${key}`,
				hash: { algorithm: "sha256", value: artifact.revision },
				asOf: "2026-01-02T00:00:00Z",
				accessClassification: "restricted",
				usagePolicy: { id: "policy.operator-data", version: "r1" },
			},
			connectorRef: { id: "connector.operator", revision: "r1" },
			adapterRef: { id: "operator-file", version: "0.1.0" },
			sourceKind: "operator-file",
			retrievedAt: now.toISOString(),
			format: events ? "csv" : "json",
			parserRef: { id: events ? "csv-parse" : "json", version: "1" },
			jurisdiction: "US-TX",
			units: events
				? eventUnits
				: key === "scenarios"
					? [{ field: "models.states.residualLoss", unit: register.currency, origin: "operator-declared" }]
					: [],
			byteLength: bytes.byteLength,
			accessNotes: "Operator-only",
			licenseNotes: "Synthetic fixture",
			revisionOrigin: "operator-declared",
		});
		if (source.kind !== "source-artifact") throw new Error("invalid_fixture");
		return { bytes, artifact: source };
	}
	/** Adds a table of past events that the first risk of the register names as its evidence. */
	function observe(revision?: string) {
		texts.set("seismicity", EVENTS);
		const { id, revision: current } = reference("seismicity");
		register.entries[0].evidenceRefs = [{ id, revision: revision ?? current }];
		texts.set("register", JSON.stringify(register));
		bind();
	}
	/** Three risks with losses in millions, in place of the smallest possible register. */
	function usePad() {
		Object.assign(register, structuredClone(pad.register));
		texts.set("register", JSON.stringify(register));
		texts.set("policy", JSON.stringify(pad.policy));
		texts.set("scenarios", JSON.stringify({ version: "0.1.0", models: pad.models }));
		bind();
	}
	const fetchSource = async (
		reference: { id: string; revision: string },
		principal: SourcePrincipal,
		operation: "read" | "export",
	) => {
		assert.deepEqual(principal, who);
		assert.ok(["read", "export"].includes(operation));
		if (revoked.has(reference.id)) throw new Error("source_unavailable");
		return fetched(reference.id);
	};
	const currentSnapshot = async () => ({
		...current,
		authorityRevision: createHash("sha256")
			.update(JSON.stringify([...revoked]))
			.digest("hex"),
	});
	const options = {
		current: currentSnapshot,
		fetchSource,
		contentGuard: (text: string) => guard(text),
		maxSourceAgeSeconds: 86400,
		clock: () => clock(),
	};
	return {
		service: new RiskAssessmentService(options),
		options,
		current,
		register,
		policy,
		scenarios,
		texts,
		bind,
		fetched,
		observe,
		usePad,
		fetchSource,
		revoke: (id = "evidence.register") => revoked.add(id),
		setGuard: (value: typeof guard) => {
			guard = value;
		},
		setClock: (value: typeof clock) => {
			clock = value;
		},
	};
}
