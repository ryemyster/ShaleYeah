import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { z } from "zod";
import { type TaskSourceOptions, type TaskSourceRole, TaskSourceService } from "../src/task-sources.js";

/** What a role sees of its sources. */
class Service extends TaskSourceService<"firstRef" | "secondRef"> {
	readonly own = this.sources;
}

const scope = { customerId: "operator", assetId: "asset", taskId: "task", employeeId: "analyst" };
const who = { subjectId: "run", customerId: "operator", employeeId: "analyst", scopes: ["role:read"] };
const taskRef = { id: "task", revision: "r1" };
const usagePolicy = { id: "policy.data", version: "r1" };

/** A task with two sources. A test changes one thing and sees what is refused. */
function fixture() {
	const texts: Record<string, string> = { "evidence.a": '{"rate": 90}', "evidence.b": '"😀 one"' };
	const state = { rights: "a".repeat(64), status: "assigned", now: "2026-01-02T12:00:00Z", secret: "", reads: 0 };
	const reference = (id: string) => {
		const hash = createHash("sha256").update(texts[id]).digest("hex");
		return { id, revision: hash, uri: `urn:sha256:${hash}` };
	};
	const exact = (id: string) => ({ id, revision: reference(id).revision });
	const task = () => ({
		contractVersion: "0.1.0",
		kind: "task-assignment",
		...taskRef,
		scope,
		outcome: "Read two sources",
		requiredCapabilities: ["read"],
		inputs: Object.keys(texts).map(reference),
		constraints: [],
		status: state.status,
		workProductRefs: [],
		reviewDecisionRefs: [],
	});
	const named = { firstRef: exact("evidence.a"), secondRef: exact("evidence.b") };
	const options: TaskSourceOptions = {
		current: async () => ({ task: task(), authorityRevision: state.rights, ...named }),
		fetchSource: async ({ id }) => {
			state.reads += 1;
			const bytes = Buffer.from(texts[id]);
			const evidence = {
				id,
				revision: reference(id).revision,
				uri: `urn:${id}`,
				hash: { algorithm: "sha256", value: reference(id).revision },
				asOf: "2026-01-02T00:00:00Z",
				accessClassification: "restricted",
				usagePolicy,
			};
			const artifact = {
				contractVersion: "0.2.0",
				kind: "source-artifact",
				scope,
				taskRevision: "r1",
				artifact: reference(id),
				evidence,
				connectorRef: { id: "connector.operator", revision: "r1" },
				adapterRef: { id: "operator-file", version: "0.1.0" },
				sourceKind: "operator-file",
				retrievedAt: "2026-01-02T12:00:00Z",
				format: "json",
				parserRef: { id: "json-shape", version: "0.1.0" },
				jurisdiction: "US-TX",
				units: [],
				byteLength: bytes.byteLength,
				accessNotes: "Operator only",
				licenseNotes: "Synthetic",
				revisionOrigin: "operator-declared",
			};
			return { artifact, bytes };
		},
		contentGuard: async (text) => !state.secret || !text.includes(state.secret),
		maxSourceAgeSeconds: 86400,
		clock: () => new Date(state.now),
	};
	const open = (
		change: Partial<TaskSourceOptions> = {},
		maxSources?: number,
		mayBeUnread?: TaskSourceRole<"firstRef" | "secondRef">["mayBeUnread"],
	) =>
		new Service({ ...options, ...change }, {
			references: ["firstRef", "secondRef"],
			mayBeUnread,
			maxSources,
			formats: ["json"],
			scopes: ["role:read"],
			refuse: (code, help) => Object.assign(new Error(help ?? code), { code }),
		} satisfies TaskSourceRole<"firstRef" | "secondRef">);
	return { texts, state, named, reference, exact, open, options };
}

test("all sources of the task are read together, and found by the setting that names them", async () => {
	const f = fixture();
	const sources = f.open().own;
	const packet = await sources.load(taskRef, who, "read");
	assert.equal(packet.snapshots.length, 2);
	assert.deepEqual(sources.json(sources.named(packet, "firstRef")), { rate: 90 });
	assert.deepEqual(await sources.deliver(packet, { answer: 1 }), { answer: 1 });
});

test("a page counts whole characters, and names where the next one starts", async () => {
	const f = fixture();
	const first = await f.open().readSource(f.exact("evidence.b"), who, 0, 2);
	assert.deepEqual([first.text, first.nextOffset, first.offsetUnit], ['"😀', 2, "unicode-code-points"]);
	const last = await f.open().readSource(f.exact("evidence.b"), who, 2);
	assert.deepEqual([last.text, last.nextOffset], [' one"', null]);
	assert.equal(f.open().own.page("abc", 1, 1).text, "b");
});

test("a wrong page is refused before a source is opened", async () => {
	const f = fixture();
	for (const [offset, maxChars] of [
		[-1, 1],
		[0.5, 1],
		[0, 0],
		[0, 32_001],
	])
		await assert.rejects(f.open().readSource(f.exact("evidence.a"), who, offset, maxChars), {
			code: "invalid_pagination",
		});
	assert.equal(f.state.reads, 0);
});

for (const [name, change, code] of [
	["the rights changed", (f) => void (f.state.rights = "b".repeat(64)), "revision_mismatch"],
	["the task ended", (f) => void (f.state.status = "cancelled"), "task_unavailable"],
	["a source became too old", (f) => void (f.state.now = "2026-01-04T00:00:00Z"), "stale_source"],
	["the result holds a secret", (f) => void (f.state.secret = "answer"), "unsafe_content"],
] as [string, (f: ReturnType<typeof fixture>) => void, string][])
	test(`a result is not given out when ${name} meanwhile`, async () => {
		const f = fixture();
		const sources = f.open().own;
		const packet = await sources.load(taskRef, who, "read");
		change(f);
		await assert.rejects(sources.deliver(packet, { answer: 1 }), { code });
	});

test("a task must have exactly the named sources, unless the role accepts more", async () => {
	const f = fixture();
	f.texts["evidence.c"] = "{}";
	await assert.rejects(f.open().own.load(taskRef, who, "read"), { code: "source_binding_mismatch" });
	assert.equal((await f.open({}, 3).own.load(taskRef, who, "read")).snapshots.length, 3);
	f.named.secondRef = f.named.firstRef;
	await assert.rejects(f.open({}, 3).own.load(taskRef, who, "read"), { code: "source_binding_mismatch" });
});

test("another task, an unknown source, bad JSON, a cancelled call and too much data are refused", async () => {
	const f = fixture();
	const sources = f.open().own;
	await assert.rejects(sources.load({ ...taskRef, revision: "r2" }, who, "read"), { code: "revision_mismatch" });
	await assert.rejects(sources.load(taskRef, who, "read", AbortSignal.abort()), { code: "cancelled" });
	await assert.rejects(f.open().readSource({ id: "evidence.x", revision: "r1" }, who), { code: "source_not_supplied" });
	await assert.rejects(f.open().reviewSource("evidence.x", who), { code: "source_not_supplied" });
	const packet = await sources.load(taskRef, who, "read");
	assert.throws(() => sources.json({ ...packet.snapshots[0], text: "{" }), { code: "invalid_content" });
	assert.throws(() => sources.named({ ...packet, snapshots: [] }, "firstRef"), { code: "source_binding_mismatch" });
	for (const id of ["evidence.a", "evidence.b"]) f.texts[id] = JSON.stringify("x".repeat(4_100_000));
	Object.assign(f.named, { firstRef: f.exact("evidence.a"), secondRef: f.exact("evidence.b") });
	await assert.rejects(sources.load(taskRef, who, "read"), { code: "source_limit" });
});

test("a refusal names the revision of the task and its sources, but only to somebody who works on it", async () => {
	const f = fixture();
	const { own } = f.open();
	const message = (run: Promise<unknown>) =>
		run.then(
			() => "",
			(error: Error) => error.message,
		);
	// A model wrote the revision of its own work here, and was only told "revision_mismatch".
	const wrong = { ...taskRef, revision: "r2" };
	assert.match(await message(own.load(wrong, who, "read")), /This task has the revision r1/);
	const unknown = { id: "evidence.x", revision: "r1" };
	const named = await message(own.readSource(unknown, who));
	for (const id of ["evidence.a", "evidence.b"]) assert.ok(named.includes(`${id} (revision ${f.exact(id).revision})`));
	assert.equal(await message(own.load({ ...taskRef, id: "task.other" }, who, "read")), "revision_mismatch");
	for (const stranger of [
		{ ...who, customerId: "other" },
		{ ...who, employeeId: "other" },
		{ ...who, scopes: [] },
	]) {
		assert.equal(await message(own.load(wrong, stranger, "read")), "revision_mismatch");
		assert.equal(await message(own.readSource(unknown, stranger)), "source_not_supplied");
	}
	assert.equal(f.state.reads, 0);
});

test("the metadata and the copy for a reviewer name the exact source", async () => {
	const f = fixture();
	const metadata = await f.open().sourceMetadata(f.exact("evidence.a"), "export", who);
	assert.deepEqual([metadata.operation, metadata.sourceArtifact.artifact], ["export", f.reference("evidence.a")]);
	const review = await f.open().reviewSource("evidence.a", who);
	assert.equal(Buffer.from(review.bytes).toString(), f.texts["evidence.a"]);
	assert.deepEqual(Object.keys(review.artifact), ["artifact", "evidence", "retrievedAt"]);
});

test("a server without its hooks or with an impossible age limit does not start", () => {
	const f = fixture();
	for (const change of [{ maxSourceAgeSeconds: 0 }, { maxSourceAgeSeconds: 1.5 }, { current: undefined as never }])
		assert.throws(() => f.open(change), { code: "configuration" });
});

test("a role can have settings of its own, which are checked and compared like the sources", async () => {
	const f = fixture();
	const own = { limits: [1, 2] };
	const refuse = (code: string) => Object.assign(new Error(code), { code });
	class WithSettings extends TaskSourceService<"firstRef" | "secondRef", { limits: number[] }> {
		readonly own = this.sources;
	}
	const { current, ...rest } = f.options;
	const service = new WithSettings(
		{ ...rest, current: async () => ({ ...((await current()) as object), ...structuredClone(own) }) },
		{
			references: ["firstRef", "secondRef"],
			settings: { limits: z.array(z.number()) },
			check: ({ limits }) => {
				if (new Set(limits).size !== limits.length) throw refuse("duplicate_limit");
			},
			formats: ["json"],
			scopes: [],
			refuse,
		},
	);
	const packet = await service.own.load(taskRef, who, "read");
	assert.deepEqual(packet.config.limits, [1, 2]);
	own.limits = [1, 3];
	await assert.rejects(service.own.deliver(packet, {}), { code: "revision_mismatch" });
	own.limits = [1, 1];
	await assert.rejects(service.readSource(f.exact("evidence.a"), who), { code: "duplicate_limit" });
});

test("a task or setting that holds a secret is not used", async () => {
	const f = fixture();
	f.state.secret = "Read two sources";
	await assert.rejects(f.open().own.load(taskRef, who, "read"), { code: "unsafe_content" });
});

/** A task with a third input, which cannot be read for this reason. */
function withUnreadable(id: string, code: string, mayBeUnread?: string[]) {
	const f = fixture();
	f.texts["evidence.c"] = "[]";
	const fetchSource: TaskSourceOptions["fetchSource"] = async (reference, ...rest) => {
		if (reference.id === id) throw Object.assign(new Error(code), { code });
		return f.options.fetchSource(reference, ...rest);
	};
	return f.open({ fetchSource }, 3, mayBeUnread).own.load(taskRef, who, "read");
}

test("a role that checks data learns which further input gave nothing, and why", async () => {
	const { snapshots, unread } = await withUnreadable("evidence.c", "source_unavailable", ["source_unavailable"]);
	assert.equal(snapshots.length, 2);
	assert.deepEqual(
		unread.map(({ ref, code }) => [ref.id, code]),
		[["evidence.c", "source_unavailable"]],
	);
	const complete = await fixture().open({}, 3, ["source_unavailable"]).own.load(taskRef, who, "read");
	assert.deepEqual(complete.unread, []);
});

for (const [name, load, code] of [
	[
		"another reason",
		() => withUnreadable("evidence.c", "revision_mismatch", ["source_unavailable"]),
		"revision_mismatch",
	],
	[
		"an input that the role names",
		() => withUnreadable("evidence.a", "source_unavailable", ["source_unavailable"]),
		"source_unavailable",
	],
	["a role without this setting", () => withUnreadable("evidence.c", "source_unavailable"), "source_unavailable"],
	["a missing right", () => withUnreadable("evidence.c", "access_denied", ["source_unavailable"]), "access_denied"],
] as const)
	test(`${name}: an input that cannot be read still stops the work`, async () => {
		await assert.rejects(load(), { code });
	});

test("no role can go on without the right to an input", () => {
	for (const code of ["access_denied", "authority_denied", "source_use_denied", "scope_mismatch"])
		assert.throws(() => fixture().open({}, 3, [code]), { code: "configuration" });
});
