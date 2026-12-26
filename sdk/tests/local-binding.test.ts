import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { EmployeeEventContext } from "@shaleyeah/contracts/events";
import { z } from "zod";
import { parseEmployeeReviewPolicy, type ReviewRoleAdapter } from "../src/employee-review.js";
import { type LocalRole, localBindingFields, openLocalBinding, openLocalRecords } from "../src/local-binding.js";

const SECRET = "synthetic-access-value-only";
const context: EmployeeEventContext = {
	runId: "local-run-1",
	traceId: "1234567890abcdef1234567890abcdef",
	scope: { customerId: "operator-fixture", assetId: "well-fixture", taskId: "task-fixture", employeeId: "reservoir" },
	taskRevision: "r1",
	qualification: "fixture",
};

async function inFolder(run: (root: string, options: Parameters<typeof openLocalRecords>[0]) => Promise<void>) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "employee-local-binding-")));
	const directory = path.join(root, "state");
	const secretFile = path.join(root, "key");
	writeFileSync(secretFile, SECRET, { mode: 0o600 });
	try {
		await run(root, {
			directory,
			auditFile: path.join(directory, "events.jsonl"),
			producer: { id: "fixture", version: "1" },
			context,
			sensitiveFiles: async () => [secretFile],
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("records are private, and a secret or private key never passes the content check", async () => {
	await inFolder(async (_root, options) => {
		const { emitter, contentGuard } = await openLocalRecords(options);
		await emitter.emit("source", "started");
		assert.match(readFileSync(options.auditFile, "utf8"), /"eventType":"source"/);
		assert.equal(await contentGuard("oil rate 90 bbl/day"), true);
		assert.equal(await contentGuard(`rate ${SECRET}`), false);
		assert.equal(await contentGuard("-----BEGIN PRIVATE KEY-----"), false);
	});
});

test("the content check asks for the current secrets, and an unreadable one stops it", async () => {
	await inFolder(async (root, options) => {
		const files = [path.join(root, "key")];
		const { contentGuard } = await openLocalRecords({ ...options, sensitiveFiles: async () => files });
		const added = path.join(root, "added");
		writeFileSync(added, "another-access-value", { mode: 0o600 });
		assert.equal(await contentGuard("another-access-value"), true);
		files.push(added);
		assert.equal(await contentGuard("another-access-value"), false);
		chmodSync(added, 0o644);
		await assert.rejects(contentGuard("harmless"));
	});
});

test("the shared fields refuse an unknown setting, and leave the role's own to the server", () => {
	const schema = z.object({ ...localBindingFields, version: z.literal("0.1.0") }).strict();
	const person = { uid: 501, subjectId: "operator" };
	const value = {
		version: "0.1.0",
		sourceAuthority: "operator-attested-export",
		qualification: "fixture",
		directory: "/private/state",
		auditFile: "/private/state/events.jsonl",
		correlation: { runId: "run", traceId: "a".repeat(32) },
		task: {},
		connectorConfiguration: {},
		sourceOperations: ["read"],
		localOperator: person,
		sensitiveFiles: [],
		maxSourceAgeSeconds: 60,
	};
	assert.ok(schema.safeParse(value).success);
	assert.ok(schema.safeParse({ ...value, review: { policy: {}, localReviewer: person } }).success);
	for (const change of [{ approveAutomatically: true }, { sourceOperations: ["write"] }, { localOperator: { uid: 1 } }])
		assert.equal(schema.safeParse({ ...value, ...change }).success, false);
});

const now = new Date("2026-01-02T12:00:00Z");
const uid = process.getuid!();
const inputs = [{ id: "evidence.one", revision: "r1", uri: "urn:one" }];
const task = {
	contractVersion: "0.1.0",
	kind: "task-assignment",
	id: "task-fixture",
	revision: "r1",
	scope: context.scope,
	outcome: "Read one source",
	requiredCapabilities: ["read"],
	inputs,
	constraints: [],
	status: "assigned",
	workProductRefs: [],
	reviewDecisionRefs: [],
};
const who = { subjectId: "operator", customerId: "operator-fixture", employeeId: "reservoir" };
const usagePolicy = { id: "policy.data", version: "r1" };
const bindingSettings = (root: string) => ({
	version: "0.1.0" as const,
	selected: "one",
	limit: 5,
	sourceAuthority: "operator-attested-export",
	qualification: "fixture",
	directory: path.join(root, "state"),
	auditFile: path.join(root, "state", "events.jsonl"),
	correlation: { runId: "run", traceId: "a".repeat(32) },
	task,
	connectorConfiguration: {
		contractVersion: "0.2.0",
		manifest: {
			contractVersion: "0.2.0",
			kind: "data-connector-manifest",
			id: "connector.operator",
			revision: "r1",
			owner: { customerId: who.customerId, employeeId: who.employeeId },
			sourceKinds: ["operator-file"],
			formats: ["json"],
			allowedOperations: ["fetch"],
			requiredScopes: ["source:read"],
			limits: { maxBytes: 1000, maxAgeSeconds: 86400, timeoutMs: 1000 },
		},
		transport: { ref: { id: "operator-file", version: "0.1.0" }, settings: { workspaceRoot: root } },
		auth: null,
		scope: context.scope,
		taskRevision: "r1",
		grant: {
			subjectId: who.subjectId,
			scope: context.scope,
			taskRevision: "r1",
			connectorId: "connector.operator",
			sourceIds: ["evidence.one"],
			operations: ["fetch"],
			requiredScopes: ["source:read"],
			usagePolicy,
			expiresAt: "2026-01-02T13:00:00Z",
			revoked: false,
		},
		sources: [
			{
				evidence: {
					id: "evidence.one",
					revision: "r1",
					uri: "urn:one",
					hash: { algorithm: "sha256", value: "a".repeat(64) },
					asOf: "2026-01-02T00:00:00Z",
					accessClassification: "restricted",
					usagePolicy,
				},
				sourceKind: "operator-file",
				format: "json",
				locator: "one.json",
				jurisdiction: "US-TX",
				units: [],
				accessNotes: "Operator only",
				licenseNotes: "Synthetic",
			},
		],
	},
	sourceOperations: ["read"],
	localOperator: { uid, subjectId: who.subjectId },
	sensitiveFiles: [] as string[],
	maxSourceAgeSeconds: 60,
	review: {
		localReviewer: { uid, subjectId: "reviewer" },
		policy: {
			version: "0.1.0",
			id: "review.fixture",
			revision: "r1",
			task,
			requester: { ...who, scopes: ["role:read", "source:read"] },
			reviewerIds: ["reviewer"],
			operation: "record",
			destination: "private-records",
			expiresAt: "2026-01-02T13:00:00Z",
			grantTtlSeconds: 60,
			maxPacketBytes: 2000,
			maxRecords: 2,
			revoked: false,
			requiredGates: [],
			allowedUsagePolicies: [usagePolicy],
			contextPolicy: usagePolicy,
			retentionPolicy: usagePolicy,
		},
	},
});
type BindingSettings = ReturnType<typeof bindingSettings>;
const schema = z
	.object({ ...localBindingFields, version: z.literal("0.1.0"), selected: z.string(), limit: z.number() })
	.strict();
const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "fixture", version: "1" },
	settings: schema,
	mayChange: ["selected"],
	accepts: (connector) => connector.sources.every((source) => source.format === "json"),
	readScope: "role:read",
	humanScope: "role:human-review",
	parsePolicy: (value) =>
		parseEmployeeReviewPolicy(value, { operation: "record", destination: "private-records" } as ReviewRoleAdapter),
	refuse: (code) => new Error(code),
};

const noReview = () => ({ close: () => {} });

/** A private configuration in its own folder. `save` writes it again after a change. */
async function withBinding(
	prepare: (settings: BindingSettings) => void,
	run: (
		open: () => ReturnType<typeof openLocalBinding<z.infer<typeof schema>>>,
		settings: BindingSettings,
		save: () => void,
	) => Promise<void>,
) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "employee-local-role-")));
	const file = path.join(root, "binding.json");
	const settings = bindingSettings(root);
	const save = () => writeFileSync(file, JSON.stringify(settings), { mode: 0o600 });
	try {
		prepare(settings);
		save();
		await run(() => openLocalBinding(file, role, () => now), settings, save);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("a role's named settings, its rights and its reviewer are read again for every use", async () => {
	await withBinding(
		() => {},
		async (open, settings, save) => {
			const binding = await open();
			const served = binding.serve({}, noReview);
			const before = binding.authorityRevision(await binding.current());
			const sources = binding.currentSources(["selected"]);
			assert.deepEqual(await sources(), { task, authorityRevision: before, selected: "one" });
			settings.selected = "two";
			settings.sourceOperations = ["read", "export"];
			save();
			const after = await binding.current();
			assert.equal(after.selected, "two");
			assert.notEqual(binding.authorityRevision(after), before);
			assert.equal((await sources()).selected, "two");
			assert.deepEqual(await served.reviewer?.(), { ...who, subjectId: "reviewer", scopes: ["role:human-review"] });
			settings.review.localReviewer.subjectId = "somebody-else";
			save();
			await assert.rejects(served.reviewer!(), /authority_denied/);
		},
	);
});

for (const [name, change, code] of [
	["another limit", (s: BindingSettings) => void (s.limit = 6), /configuration_changed/],
	[
		"another file of a source",
		(s: BindingSettings) => void (s.connectorConfiguration.sources[0].locator = "two.json"),
		/configuration_changed/,
	],
	[
		"a withdrawn grant",
		(s: BindingSettings) => void (s.connectorConfiguration.grant.revoked = true),
		/authority_denied/,
	],
	[
		"an expired grant",
		(s: BindingSettings) => void (s.connectorConfiguration.grant.expiresAt = "2026-01-02T11:00:00Z"),
		/authority_denied/,
	],
	[
		"a grant for somebody else",
		(s: BindingSettings) => void (s.connectorConfiguration.grant.subjectId = "somebody-else"),
		/access_denied/,
	],
	[
		"a review policy for another requester",
		(s: BindingSettings) => void (s.review.policy.requester.subjectId = "somebody-else"),
		/^Error: configuration$/,
	],
] as const)
	test(`${name} stops a running server`, async () => {
		await withBinding(
			() => {},
			async (open, settings, save) => {
				const binding = await open();
				change(settings);
				save();
				await assert.rejects(binding.current(), code);
			},
		);
	});

for (const [name, change] of [
	["a relative folder", (s: BindingSettings) => void (s.directory = "state")],
	["an audit file outside the folder", (s: BindingSettings) => void (s.auditFile = "/private/other/events.jsonl")],
	["a connector for another task", (s: BindingSettings) => void (s.connectorConfiguration.taskRevision = "r2")],
	[
		"a source that the role does not accept",
		(s: BindingSettings) => void (s.connectorConfiguration.sources[0].format = "csv"),
	],
	["an account that is not enrolled", (s: BindingSettings) => void (s.localOperator.uid = uid + 1)],
] as const)
	test(`${name} stops the start`, async () => {
		await withBinding(change, async (open) => void (await assert.rejects(open())));
	});

test("a source is given only to the operator, for a permitted use, in the named revision", async () => {
	await withBinding(
		() => {},
		async (open) => {
			const binding = await open();
			let reads = 0;
			const fetchSource = binding.fetchFrom(() => ({
				request: (id: string) => id,
				fetch: async (id: string) => {
					reads += 1;
					return { artifact: { artifact: { id, revision: "r1" } } };
				},
			}));
			const reader = binding.serve({}, noReview).localPrincipal;
			const reference = { id: "evidence.one", revision: "r1" };
			for (const [caller, use, code] of [
				[{ ...reader, subjectId: "somebody-else" }, "read", /source_use_denied/],
				[reader, "export", /source_use_denied/],
				[{ ...reader, scopes: ["source:read"] }, "read", /access_denied/],
			] as const)
				await assert.rejects(fetchSource(reference, caller, use), code);
			assert.equal(reads, 0);
			assert.equal((await fetchSource(reference, reader, "read")).artifact.artifact.id, "evidence.one");
			await assert.rejects(fetchSource({ ...reference, revision: "r2" }, reader, "read"), /revision_mismatch/);
		},
	);
});

test("without a review the operator reads with the role's scope, and there is no reviewer", async () => {
	await withBinding(
		(settings) => void Reflect.deleteProperty(settings, "review"),
		async (open) => {
			const binding = (await open()).serve({}, () => assert.fail("no review is configured"));
			assert.deepEqual(binding.localPrincipal, { ...who, scopes: ["role:read", "source:read"] });
			assert.equal(binding.reviewer, undefined);
			assert.equal(binding.reviewWorkflow, undefined);
		},
	);
});
