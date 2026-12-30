/**
 * Rehearse one employee on this machine: its real tool server with made-up data, its real service, and a model of yours.
 *
 *     cd servers/risk-analysis
 *     node --import tsx ../../scripts/rehearse.mts risk --model qwen3.5:4b --runs 3 --output /absolute/private/risk.json
 *
 * The unit is a name from `scripts/ci-agents.json`. The role gives its questions in `tests/eval/questions.json`, and in
 * `tests/eval/rehearsal-words.json` what its test data is called here: a model that reads "fixture" talks about a test.
 * It asks the model many times, so it is started by a person and never in CI. Nothing of it is needed to run an employee.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** What this needs of a server and of its test data. Each server exports them under names of its own. */
interface Binding {
	localPrincipal: { scopes: string[] };
	reviewWorkflow?: { findingCount?: () => number };
	close: () => void;
}
interface Running {
	initialize: () => Promise<void>;
	stop: () => Promise<void>;
	httpPort: () => number;
}
interface Evidence {
	usagePolicy: object;
	accessClassification: string;
}
interface Fixture {
	root: string;
	file: string;
	current: { task: { revision: string; scope: { customerId: string; employeeId: string } } };
	config: {
		correlation: object;
		connectorConfiguration: { sources: { evidence: Evidence }[] };
		review: { policy: { contextPolicy: object; retentionPolicy: object } };
	};
	close: () => Promise<void>;
}

const root = path.resolve(import.meta.dirname, "..");
const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		model: { type: "string" },
		endpoint: { type: "string", default: "http://127.0.0.1:11434/v1" },
		runs: { type: "string", default: "3" },
		output: { type: "string" },
		only: { type: "string", multiple: true, default: [] },
		reasoning: { type: "string", default: "none" },
	},
});
const json = async (file: string) => JSON.parse(await fs.readFile(file, "utf8"));
const units = await json(path.join(root, "scripts/ci-agents.json"));
const unit = units.find((row: { unit: string }) => row.unit === positionals[0]);
if (!unit || !values.model || !values.output || !path.isAbsolute(values.output))
	throw new Error("Usage: rehearse.mts UNIT --model MODEL --output /absolute/private/file.json [--runs 3]");
const server = path.join(root, "servers", unit.server);
const agent = path.join(root, "agents", unit.agent);
const load = (file: string) => import(pathToFileURL(file).href);
function named<Kind>(module: object, pattern: RegExp): Kind {
	const found = Object.entries(module).find(([name]) => pattern.test(name));
	if (!found) throw new Error(`No export ${pattern} in the server of ${unit.name}`);
	return found[1] as Kind;
}

/** The server's own test data, under names that sound like work. Git ignores the folder. */
async function realisticFixture() {
	const copy = path.join(server, "tests/_tmp_rehearsal");
	await fs.rm(copy, { recursive: true, force: true });
	await fs.cp(path.join(server, "tests/fixtures"), copy, { recursive: true });
	const words: [string, string][] = await json(path.join(agent, "tests/eval/rehearsal-words.json"));
	for (const name of await fs.readdir(copy)) {
		if (!/\.(ts|json)$/.test(name)) continue;
		const file = path.join(copy, name);
		await fs.writeFile(
			file,
			words.reduce((text, [from, to]) => text.replaceAll(from, to), await fs.readFile(file, "utf8")),
		);
	}
	return copy;
}

const CHAT = "/chat/completions";
/** Passes a chat request on with one more setting, because a laptop is too slow for a model that thinks at length.
 * It knows one address, and takes none from the request. */
async function modelProxy(endpoint: string, reasoning: string) {
	const proxy = http.createServer(async (request, response) => {
		if (request.method !== "POST" || request.url !== `/v1${CHAT}`) return void response.writeHead(404).end();
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk as Buffer);
		const body = JSON.stringify({ ...JSON.parse(Buffer.concat(chunks).toString()), reasoning_effort: reasoning });
		const headers = { "content-type": "application/json" };
		const answer = await fetch(`${endpoint}${CHAT}`, { method: "POST", headers, body }).catch(
			() => new Response("{}", { status: 503 }),
		);
		response.writeHead(answer.status, headers).end(await answer.text());
	});
	await new Promise<void>((ready) => proxy.listen(0, "127.0.0.1", ready));
	return { url: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/v1`, close: () => proxy.close() };
}

/** Ollama's own address beside the compatible one. Another server does not know it, and nothing happens there. */
async function ollama(name: "ps" | "generate", body?: object) {
	const address = new URL(`/api/${name}`, values.endpoint);
	const request = body && { method: "POST", body: JSON.stringify(body) };
	const answer = await fetch(address, request || undefined).catch(() => undefined);
	return answer?.ok ? answer.json().catch(() => undefined) : undefined;
}
/** Two models at once are too much for a machine with 16 GB: answers took five times as long, and some ran out of time. */
async function nameOtherModels() {
	const { models = [] }: { models?: { name: string }[] } = (await ollama("ps")) ?? {};
	const others = models.map(({ name }) => name).filter((name) => name !== values.model);
	if (others.length) console.error(`Also in memory: ${others.join(", ")}. On a small machine this makes answers slow.`);
}
/** Ollama keeps a model in memory for minutes after its last answer. This frees it at once. */
const unloadModel = () => ollama("generate", { model: values.model, keep_alive: 0 });

const profile = (purpose: string, owner: object, endpoint: string) => ({
	version: "0.2.0",
	id: `rehearsal-${purpose}`,
	revision: "r1",
	purpose,
	owner,
	provider: "openai-compatible",
	model: purpose === "judge" ? "not-used" : values.model,
	modelRevision: "local",
	credentialRef: null,
	capabilities: { toolUse: true, structuredOutput: true },
	limits: { timeoutMs: 120000, maxAttempts: 1, maxOutputTokens: 4096, maxRequests: 24, maxInputChars: 262144 },
	endpoint,
	residency: "on-premises",
	trust: { network: "loopback", caFile: null, clientCertificateFile: null, clientKeyFile: null },
	deployment: { project: null, region: null, apiVersion: null, maxTokensField: "max_tokens" },
});

// The servers read their port when they are made. Zero takes any that is free.
process.env.PORT = "0";
const copy = await realisticFixture();
const proxy = await modelProxy(values.endpoint, values.reasoning);

/** One conversation with a server of its own, so that a submission of one run is not there in the next one. */
async function oneRun(run: number) {
	const { localBindingFixture } = await load(path.join(copy, "local-binding.ts"));
	const fixture: Fixture = await localBindingFixture({
		liveClock: true,
		publicRecord: true,
		publication: true,
		tables: true,
		regulations: true,
		observed: true,
	});
	const loadBinding = named<(file: string) => Promise<Binding>>(
		await load(path.join(server, "src/configuration.ts")),
		/^load\w+Binding$/,
	);
	const binding = await loadBinding(fixture.file);
	const Server = named<new (options: object) => Running>(
		await load(path.join(server, "src/index.ts")),
		/^[A-Z]\w+Server$/,
	);
	const folder = path.join(fixture.root, "service");
	const files = await privateFiles(folder, fixture);
	const token = randomBytes(32).toString("hex");
	const source = await fs.readFile(path.join(server, "examples/local-http.mjs"), "utf8");
	const tools = [...source.matchAll(/"([a-z]+(?:_[a-z]+)+)"/g)].map((match) => match[1]);
	const scope = [`${binding.localPrincipal.scopes.find((name) => name.endsWith(":read"))}`];
	const toolScopes = Object.fromEntries([...tools, "prepare_review", "get_review_status"].map((name) => [name, scope]));
	// Some servers write a note with the operator's model. The Geologist refuses a server that has another one than itself.
	const { loadHostModels } = await load(path.join(root, "sdk/dist/index.js"));
	const { modelRuntime } = await loadHostModels("REHEARSAL", { REHEARSAL_MODEL_CONFIG_FILE: files.MODEL });
	const running = new Server({
		...binding,
		modelRuntime,
		http: {
			access: {
				mode: "local",
				principal: binding.localPrincipal,
				accessToken: token,
				bindHost: "127.0.0.1",
				allowedHosts: ["127.0.0.1"],
				allowedOrigins: [],
				policy: { id: "access.rehearsal", version: "r1", connectionScopes: scope, resourceScopes: {}, toolScopes },
				audit: async () => {},
			},
		},
	});
	try {
		await running.initialize();
		const tokenFile = path.join(folder, "tool-token");
		await fs.writeFile(tokenFile, token, { mode: 0o600 });
		const backend = { URL: `http://127.0.0.1:${running.httpPort()}/mcp`, ACCESS_TOKEN_FILE: tokenFile };
		const recording = path.join(folder, "recordings.json");
		const only = values.only.flatMap((id) => ["--only", id]);
		await python(
			[
				"shaleyeah_employee.rehearse",
				"app.context_runtime",
				"tests/eval/questions.json",
				"--runs",
				"1",
				"--output",
				recording,
				...only,
			],
			{ REHEARSAL_FILES: JSON.stringify(files), REHEARSAL_SERVER: JSON.stringify(backend) },
			"ignore",
		);
		const saved = binding.reviewWorkflow?.findingCount?.();
		console.error(`Run ${run} ended. Saved without a reviewer: ${saved ?? "not known"}`);
		const document = await json(recording);
		for (const record of document.recordings) record.run = run;
		return document;
	} finally {
		await running.stop();
		binding.close();
		await fixture.close();
	}
}

/** The private files of an operator, made from the examples of the role. Returns the ones that its settings name. */
async function privateFiles(folder: string, { config, current: { task } }: Fixture) {
	await fs.mkdir(folder, { mode: 0o700 });
	const keep = async (name: string, value: unknown) => {
		const file = path.join(folder, name);
		await fs.writeFile(file, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
		return file;
	};
	const [service, tasks, policy, events] = await Promise.all(
		["service.json", "tasks.json", "context-policy.json", "events.json"].map((name) =>
			json(path.join(agent, "examples", name)),
		),
	);
	const evidence = config.connectorConfiguration.sources.map((entry) => entry.evidence);
	const later = new Date(Date.now() + 86_400_000).toISOString();
	const person = "reviewer.jane";
	const policies = new Map(evidence.map(({ usagePolicy }) => [JSON.stringify(usagePolicy), usagePolicy]));
	Object.assign(tasks.tasks[0], { assignment: task, people: [person], expiresAt: later });
	tasks.tasks[0].sources = {
		usagePolicies: [...policies.values()],
		accessClassifications: [...new Set(evidence.map((item) => item.accessClassification))],
		retentionExpiresAt: later,
	};
	// The reviewer's server takes only work whose context followed its own two policies.
	const { contextPolicy, retentionPolicy } = config.review.policy;
	Object.assign(policy, { contextPolicy, reservedTokens: 4096, maxSourceAgeSeconds: 31536000 });
	Object.assign(policy.budget, { maxBytes: 400000, maxTokens: 200000 });
	policy.retention.policy = retentionPolicy;
	const { scope, revision } = task;
	Object.assign(events.context, config.correlation, { scope, taskRevision: revision, qualification: "fixture" });
	events.jsonlFile = path.join(folder, "events.jsonl");
	const personToken = await keep("person-token", randomBytes(32).toString("hex"));
	Object.assign(service, {
		signIn: { mode: "local", people: { [person]: `file:${personToken}` } },
		stateDirectory: path.join(folder, "state"),
		auditFile: path.join(folder, "audit.jsonl"),
		contextPolicyFile: await keep("context-policy.json", policy),
		tasksFile: await keep("tasks.json", tasks),
	});
	const owner = { customerId: scope.customerId, employeeId: scope.employeeId };
	const models = Object.fromEntries(
		["agent", "synthesis", "judge"].map((name) => [name, profile(name, owner, proxy.url)]),
	);
	const endpointPolicy = { allowedEndpoints: [proxy.url], allowedResidency: ["on-premises"] };
	return {
		SERVICE: await keep("service.json", service),
		MODEL: await keep("models.json", { version: "0.2.0", ...models, qualificationFile: null, endpointPolicy }),
		EVENT: await keep("events.json", events),
	};
}

/** Runs a module in the employee's own environment, and returns its exit code. */
const python = (args: string[], env: Record<string, string>, stdout: "ignore" | "inherit") =>
	new Promise<number>((done) => {
		const own = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env };
		const child = spawn(path.join(agent, ".venv/bin/python"), ["-m", ...args], {
			cwd: agent,
			stdio: ["ignore", stdout, "inherit"],
			env: own,
		});
		child.on("exit", (code) => done(code ?? 1));
	});

const tidy = () => Promise.all([unloadModel(), fs.rm(copy, { recursive: true, force: true })]);
for (const signal of ["SIGINT", "SIGTERM"] as const)
	process.once(signal, () => void tidy().finally(() => process.exit(1)));
await nameOtherModels();
try {
	const documents = [];
	for (let run = 1; run <= Number(values.runs); run++) documents.push(await oneRun(run));
	const recordings = documents.flatMap((document) => document.recordings);
	const all = { ...documents[0], runs: documents.length, recordings };
	await fs.writeFile(values.output, JSON.stringify(all), { mode: 0o600, flag: "wx" });
	await python(["shaleyeah_evaluations.answers", values.output, "--rules", "app/answer-rules.json"], {}, "inherit");
} finally {
	proxy.close();
	await tidy();
}
