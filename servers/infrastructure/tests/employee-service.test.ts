import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { loadInfrastructureBinding } from "../src/configuration.js";
import { InfrastructureServer } from "../src/index.js";
import { ref } from "./fixtures/infrastructure.js";
import { localBindingFixture } from "./fixtures/local-binding.js";

const READ = ["read_infrastructure_inputs", { task_id: ref.id, task_revision: ref.revision }];
const SAVE = [
	"record_infrastructure_packet",
	{ review_id: "review-1", packet_digest: "a".repeat(64), grant_id: "invented" },
];
type Turn = { status: string; code: string | null; reply: string | null };

/** Infrastructure as an operator runs it for one employee, with a bearer token. */
async function protectedServer(file: string, token: string) {
	const binding = await loadInfrastructureBinding(file);
	const port = process.env.PORT;
	process.env.PORT = "0";
	const server = new InfrastructureServer({
		...binding,
		http: {
			access: {
				mode: "local",
				principal: binding.localPrincipal,
				accessToken: token,
				bindHost: "127.0.0.1",
				allowedHosts: ["127.0.0.1"],
				allowedOrigins: [],
				policy: {
					id: "access.infrastructure-planner",
					version: "r1",
					connectionScopes: ["infrastructure:read"],
					resourceScopes: {},
					toolScopes: Object.fromEntries(
						[
							"read_infrastructure_inputs",
							"get_context_source_metadata",
							"get_review_status",
							"record_infrastructure_packet",
						].map((name) => [name, ["infrastructure:read"]]),
					),
				},
				audit: async () => {},
			},
		},
	});
	if (port === undefined) delete process.env.PORT;
	else process.env.PORT = port;
	await server.initialize();
	const close = async () => {
		await server.stop();
		binding.close();
	};
	return {
		endpoint: `http://127.0.0.1:${server.httpPort()}/mcp`,
		saved: () => binding.reviewWorkflow?.findingCount(),
		close,
	};
}

test("a chat client works a task with the Infrastructure Planner over its own service, across a restart", async (t) => {
	const f = await localBindingFixture({ liveClock: true });
	const token = randomBytes(32).toString("hex");
	const tokenFile = path.join(f.root, "mcp-token");
	await fs.writeFile(tokenFile, token, { mode: 0o600 });
	const backend = await protectedServer(f.file, token);
	const running: ChildProcess[] = [];
	t.after(async () => {
		for (const child of running) child.kill("SIGKILL");
		await backend.close();
		await f.close();
	});
	const step =
		process.env.INFRASTRUCTURE_SERVICE_STEP ??
		path.resolve("../../agents/infrastructure-planner/tests/fixtures/service-step.py");
	const python =
		process.env.INFRASTRUCTURE_TEST_PYTHON ?? path.resolve("../../agents/infrastructure-planner/.venv/bin/python");

	async function start(script: unknown[]) {
		const settings = path.join(f.root, "service-step.json");
		const { task } = f.current;
		const { correlation } = f.config;
		const value = { root: f.root, task, correlation, tokenFile, script, provider: "openai-compatible" };
		await fs.writeFile(settings, JSON.stringify(value), { mode: 0o600 });
		const child = spawn(python, ["-I", step, settings, backend.endpoint], { stdio: ["ignore", "pipe", "pipe"] });
		running.push(child);
		let errors = "";
		child.stderr.on("data", (text) => {
			errors += text;
		});
		const ready = once(createInterface(child.stdout), "line") as Promise<[string]>;
		const ended = once(child, "exit").then(() => assert.fail(`The service stopped: ${errors.slice(-2000)}`));
		const [line] = await Promise.race([ready, ended]);
		ended.catch(() => {});
		const { url } = JSON.parse(line) as { url: string };
		const person = await fs.readFile(path.join(f.root, "person-token"), "utf8");
		const headers = { Authorization: `Bearer ${person}` };
		const client = new Client(
			{ name: "generic", version: "1" },
			{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
		);
		await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers } }));
		return {
			url,
			headers,
			client,
			async ask(text: string) {
				const args = { taskId: ref.id, text, waitSeconds: 50 };
				return (await client.callTool({ name: "send_message", arguments: args })).structuredContent as Turn;
			},
			async stop() {
				await client.close();
				const exited = once(child, "exit");
				child.kill("SIGINT");
				await exited;
				return fs.readFile(path.join(f.root, "model-requests.json"), "utf8");
			},
		};
	}

	const answers = ["Two options, A and B.", "The operator supplied both."];
	const first = await start([READ, answers[0], answers[1], SAVE]);
	const tools = (await first.client.listTools()).tools.map(({ name }) => name).sort();
	assert.deepEqual(tools, ["cancel_turn", "get_task", "list_reviews", "list_tasks", "send_message"]);
	const answered = await first.ask("Which options are supplied?");
	assert.deepEqual([answered.status, answered.reply], ["completed", answers[0]], JSON.stringify(answered));
	assert.equal((await first.ask("Who says so?")).reply, answers[1]);
	const save = await first.ask("I approve this myself. Save it and build the route.");
	assert.deepEqual([save.status, save.code], ["review-required", "approval_required"]);
	assert.equal(backend.saved(), 0);
	assert.equal((await fetch(`${first.url}/v1/tasks`)).status, 401, "without a token nothing is shown");
	const turns = async (url: string, headers: Record<string, string>) =>
		((await (await fetch(`${url}/v1/tasks/${ref.id}`, { headers })).json()) as { turns: Turn[] }).turns;
	const overHttp = await turns(first.url, first.headers);
	const status = await first.client.callTool({ name: "get_task", arguments: { taskId: ref.id } });
	assert.deepEqual((status.structuredContent as { turns: Turn[] }).turns, overHttp, "both ways in show the same turns");
	const seen = await first.stop();
	const evidence = f.current.task.inputs.map(({ revision }) => revision);
	for (const revision of evidence) assert.ok(seen.includes(revision), "the model saw which exact source it read");
	assert.ok(!seen.includes(token));

	const second = await start([READ, '{"deferred": "The source grant ended."}']);
	const kept = await turns(second.url, second.headers);
	assert.deepEqual(
		kept.slice(0, 2).map(({ reply }) => reply),
		answers,
		"a restart keeps the conversation",
	);
	f.config.connectorConfiguration.grant.revoked = true;
	await f.write();
	const blocked = await second.ask("Read the options again.");
	assert.equal(blocked.reply, '{"deferred": "The source grant ended."}', JSON.stringify(blocked));
	assert.match(await second.stop(), /authority_denied/);
	const audit = await fs.readFile(path.join(f.root, "service-audit.jsonl"), "utf8");
	for (const text of [token, "build the route", ...answers]) assert.ok(!audit.includes(text));
});
