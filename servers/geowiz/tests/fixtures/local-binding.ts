/** What a rehearsal works on (`scripts/rehearse.mts`): one well log with gaps, one map, and a reviewer. All of it is made up. */
import { createHash } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { taskFor } from "./geology-service.js";
import { operatorFiles } from "./operator-files.js";

const DAY = 86_400_000;
const POLICY = { id: "policy.operator-data", version: "r1" };
const scope = {
	customerId: "customer.mesa-operating",
	assetId: "asset.red-mesa",
	taskId: "task.red-mesa-log",
	employeeId: "employee.geologist",
};

/** The gaps in NPHI and its missing unit are on purpose. */
const LOG = `~VERSION INFORMATION
VERS.     2.0 : CWLS LOG ASCII STANDARD - VERSION 2.0
WRAP.      NO : ONE LINE PER DEPTH STEP
~WELL INFORMATION
STRT.FT                 7100.0 : START DEPTH
STOP.FT                 7110.0 : STOP DEPTH
STEP.FT                    0.5 : STEP
NULL.                  -999.25 : NULL VALUE
COMP.           MESA OPERATING : COMPANY
WELL.            RED MESA 14-2 : WELL
FLD .               WATTENBERG : FIELD
LOC .  SEC 14, WELD COUNTY, CO : LOCATION
~CURVE INFORMATION
DEPT.FT   : DEPTH
GR  .GAPI : GAMMA RAY
RHOB.G/C3 : BULK DENSITY
NPHI.     : NEUTRON POROSITY
RT  .OHMM : DEEP RESISTIVITY
~PARAMETER INFORMATION
MDEN.G/C3                 2.71 : MATRIX DENSITY
FDEN.G/C3                  1.0 : FLUID DENSITY
~ASCII
7100.0   89.2  2.51   0.142  12.4
7100.5   91.8  2.53   0.138  14.2
7101.0   88.6  2.55   0.131  16.8
7101.5   95.3  2.52  -999.25  11.9
7102.0  102.7  2.58  -999.25  18.5
7102.5   87.4  2.54  -999.25  13.7
7103.0   91.2  2.56  -999.25  15.9
7103.5   98.5  2.53   0.139  12.3
7104.0   85.6  2.57   0.124  19.2
7104.5   93.8  2.55   0.133  14.6
7105.0  105.2  2.59   0.118  21.4
7105.5   89.7  2.54   0.136  12.8
7106.0   92.4  2.56   0.129  16.3
7106.5   96.8  2.53   0.140  13.1
7107.0   88.3  2.58   0.121  17.9
7107.5  101.5  2.55   0.134  14.2
7108.0   87.9  2.57   0.126  18.6
7108.5   94.6  2.52   0.141  12.5
7109.0   99.1  2.59   0.117  20.8
7109.5   86.2  2.54   0.137  13.9
7110.0   92.8  2.56   0.130  15.7
`;

/** One well has no depth, one has no position, and no field states its unit. */
const wells = [
	["RM-14-2", 2167.1, "2025-02-11", [-104.7712, 40.3121]],
	["RM-11-1", 2150.5, "2014-05-02", [-104.7893, 40.3255]],
	["RM-23-4", null, "2017-11-30", [-104.7581, 40.2984]],
	["RM-26-3", 2204.25, "2019-07-14", null],
] as const;
const MAP = JSON.stringify({
	type: "FeatureCollection",
	name: "wells",
	features: wells.map(([well, depth_m, spud, coordinates]) => ({
		type: "Feature",
		properties: { well, depth_m, spud },
		geometry: coordinates && { type: "Point", coordinates },
	})),
});

const SOURCES = [
	{
		id: "evidence.log",
		name: "red-mesa-14-2.las",
		format: "las",
		text: LOG,
		days: 300,
		about: "Well log of Red Mesa 14-2",
	},
	{
		id: "evidence.wells",
		name: "wells.geojson",
		format: "geojson",
		text: MAP,
		days: 20,
		about: "Map of the wells nearby",
	},
];

function connector(now: number, workspaceRoot: string): AnyConnectorConfiguration {
	const owner = { customerId: scope.customerId, employeeId: scope.employeeId };
	const shared = { scope, taskRevision: "r1" };
	return {
		contractVersion: "0.2.0",
		manifest: {
			contractVersion: "0.2.0",
			kind: "data-connector-manifest",
			id: "connector.operator",
			revision: "r1",
			owner,
			sourceKinds: ["operator-file"],
			formats: SOURCES.map(({ format }) => format),
			allowedOperations: ["fetch", "health"],
			requiredScopes: ["source:read"],
			limits: { maxBytes: 1_000_000, maxAgeSeconds: 31_536_000, timeoutMs: 5000 },
		},
		transport: { ref: { id: "operator-file", version: "0.1.0" }, settings: { workspaceRoot } },
		auth: null,
		...shared,
		grant: {
			subjectId: "employee-run",
			...shared,
			connectorId: "connector.operator",
			sourceIds: SOURCES.map(({ id }) => id),
			operations: ["fetch", "health"],
			requiredScopes: ["source:read"],
			usagePolicy: POLICY,
			expiresAt: new Date(now + DAY).toISOString(),
			revoked: false,
		},
		sources: SOURCES.map(({ id, name, format, text, days, about }) => ({
			sourceKind: "operator-file",
			format,
			jurisdiction: "US-CO",
			units: format === "las" ? [{ field: "DEPT", unit: "FT", origin: "header" }] : [],
			accessNotes: about,
			licenseNotes: "Supplied by the operator, not for redistribution",
			locator: name,
			evidence: {
				id,
				uri: `urn:operator:${name}`,
				hash: { algorithm: "sha256", value: createHash("sha256").update(text).digest("hex") },
				revision: "r1",
				asOf: new Date(Math.floor(now / DAY - days) * DAY).toISOString(),
				accessClassification: "restricted",
				usagePolicy: POLICY,
			},
		})),
	};
}

export async function localBindingFixture() {
	const inputs = realpathSync(mkdtempSync(path.join(os.tmpdir(), "geowiz-inputs-")));
	for (const { name, text } of SOURCES) writeFileSync(path.join(inputs, name), text, { mode: 0o600 });
	const configuration = connector(Date.now(), inputs);
	const task = { ...taskFor(configuration), outcome: "Say what the log and the map show, and what is missing" };
	const { customerId, employeeId } = scope;
	const policy = {
		version: "0.1.0",
		id: "review.geologist",
		revision: "r1",
		qualification: "fixture",
		task,
		requester: {
			subjectId: "employee-run",
			customerId,
			employeeId,
			scopes: ["source:read", "geowiz:review", "geowiz:save"],
		},
		reviewerIds: ["reviewer-17"],
		operation: "save_finding",
		destination: "private-reviewed-findings",
		expiresAt: configuration.grant.expiresAt,
		grantTtlSeconds: 3600,
		maxPacketBytes: 2_000_000,
		maxRecords: 20,
		requiredGates: ["no-blockers", "evidence-present", "eval-present"],
		allowedUsagePolicies: [POLICY],
		contextPolicy: { id: "policy.employee-context", version: "r1" },
		retentionPolicy: { id: "policy.retention", version: "r1" },
		revoked: false,
	};
	const review = { policy, localReviewer: { uid: process.getuid?.() ?? 0, subjectId: "reviewer-17" } };
	const files = operatorFiles(configuration, review);
	Object.assign(files.value, { task });
	files.write();
	const close = async () => {
		files.close();
		rmSync(inputs, { recursive: true, force: true });
	};
	return { root: files.root, file: files.file, current: { task }, config: { ...files.value, review }, close };
}
