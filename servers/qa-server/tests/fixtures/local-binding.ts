import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { depthRule, now, PUBLISHED, qaFixture, WELLS, who } from "./qa.js";

export async function localBindingFixture(
	options: {
		unsafeSource?: boolean;
		liveClock?: boolean;
		tables?: boolean;
		taskId?: string;
		nothingOpen?: boolean;
	} = {},
) {
	const f = qaFixture({ taskId: options.taskId }),
		root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "qa-binding-")));
	const inputs = path.join(root, "inputs"),
		state = path.join(root, "state"),
		file = path.join(root, "binding.json"),
		secretFile = path.join(root, "access-key");
	await fs.mkdir(inputs, { mode: 0o700 });
	await fs.mkdir(state, { mode: 0o700 });
	const secret = "synthetic-access-value-only";
	if (options.unsafeSource) {
		f.data.rows[0].period = secret;
		f.bind();
	}
	if (options.nothingOpen) f.settle();
	if (options.tables) {
		f.profile.rules.push(depthRule);
		f.addTable(WELLS);
		f.addTable(PUBLISHED);
	}
	const locator = (key: string) => `${key}.${f.fetched(`evidence.${key}`).artifact.format}`;
	await fs.writeFile(secretFile, secret, { mode: 0o600 });
	for (const [key, text] of f.texts) await fs.writeFile(path.join(inputs, locator(key)), text, { mode: 0o600 });
	const policy = {
		version: "0.1.0",
		id: "review.quality-assurance",
		revision: "r1",
		qualification: "fixture",
		task: f.current.task,
		requester: who,
		reviewerIds: ["human-data-owner"],
		operation: "record_disposition",
		destination: "private-qa-dispositions",
		expiresAt: "2026-12-28T13:00:00Z",
		grantTtlSeconds: 600,
		maxPacketBytes: 2_000_000,
		maxRecords: 20,
		requiredGates: ["no-blockers", "evidence-present", "eval-present"],
		allowedUsagePolicies: [{ id: "policy.operator-data", version: "r1" }],
		contextPolicy: { id: "policy.employee-context", version: "r1" },
		retentionPolicy: { id: "policy.retention", version: "r1" },
		revoked: false,
	};
	const owner = { customerId: who.customerId, employeeId: who.employeeId };
	const { scope, revision: taskRevision } = f.current.task;
	const connectorConfiguration = {
		contractVersion: "0.2.0",
		manifest: {
			contractVersion: "0.2.0",
			kind: "data-connector-manifest",
			id: "connector.operator",
			revision: "r1",
			owner,
			sourceKinds: ["operator-file"],
			formats: ["json", "csv"],
			allowedOperations: ["fetch"],
			requiredScopes: ["source:read"],
			limits: { maxBytes: 8_000_000, maxAgeSeconds: 86400, timeoutMs: 5000 },
		},
		transport: { ref: { id: "operator-file", version: "0.1.0" }, settings: { workspaceRoot: inputs } },
		auth: null,
		scope,
		taskRevision,
		grant: {
			subjectId: who.subjectId,
			scope,
			taskRevision,
			connectorId: "connector.operator",
			sourceIds: f.current.task.inputs.map((item) => item.id),
			operations: ["fetch"],
			requiredScopes: ["source:read"],
			usagePolicy: { id: "policy.operator-data", version: "r1" },
			expiresAt: policy.expiresAt,
			revoked: false,
		},
		sources: [...f.texts.keys()].map((key) => {
			const { evidence, sourceKind, format, jurisdiction, units, accessNotes, licenseNotes } = f.fetched(
				`evidence.${key}`,
			).artifact;
			return {
				evidence,
				sourceKind,
				format,
				jurisdiction,
				units,
				accessNotes,
				licenseNotes,
				locator: locator(key),
			};
		}),
	};
	const config = {
		version: "0.2.0",
		sourceAuthority: "operator-attested-export",
		qualification: "fixture",
		directory: state,
		auditFile: path.join(state, "events.jsonl"),
		correlation: { runId: "quality-assurance.fixture", traceId: "a".repeat(32) },
		...f.current,
		retentionSeconds: 3600,
		connectorConfiguration,
		sourceOperations: ["read", "export"],
		localOperator: { uid: process.getuid!(), subjectId: who.subjectId },
		sensitiveFiles: [secretFile],
		maxSourceAgeSeconds: 86400,
		review: { policy, localReviewer: { uid: process.getuid!(), subjectId: "human-data-owner" } },
	};
	if (options.liveClock) {
		const timestamp = new Date().toISOString(),
			expires = new Date(Date.now() + 3600000).toISOString();
		for (const source of connectorConfiguration.sources) source.evidence.asOf = timestamp;
		connectorConfiguration.grant.expiresAt = expires;
		config.review.policy.expiresAt = expires;
		f.proposal.proposal.expiresAt = new Date(Date.now() + 900_000).toISOString();
	}
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return {
		...f,
		root,
		inputs,
		file,
		config,
		secret,
		write,
		clock: options.liveClock ? () => new Date() : () => now,
		close: async () => {
			f.close();
			await fs.rm(root, { recursive: true, force: true });
		},
	};
}
