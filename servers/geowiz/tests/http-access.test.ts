import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { MCPHttpAccessConfig, MCPHttpSecurityEvent } from "@shaleyeah/sdk";
import { GeowizServer } from "../src/index.js";
import { geologyService } from "./fixtures/geology-service.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { sourceConfig } from "./fixtures/source-config.mjs";

const sample = new URL("sample-files/sample.las", import.meta.url).pathname;

function localPolicy(token: string, audit: (event: MCPHttpSecurityEvent) => void | Promise<void>): MCPHttpAccessConfig {
	return {
		mode: "local",
		accessToken: token,
		allowedHosts: ["127.0.0.1"],
		principal: {
			subjectId: "geologist-fixture",
			customerId: "fixture",
			employeeId: "geologist",
			scopes: ["mcp:connect", "geowiz:quality", "source:read"],
		},
		policy: {
			id: "geowiz-fixture",
			version: "r1",
			connectionScopes: ["mcp:connect"],
			toolScopes: { assess_quality: ["geowiz:quality"] },
			resourceScopes: {},
		},
		audit,
	};
}

async function control(url: URL, token: string) {
	const client = new Client(
		{ name: "outside-shaleyeah", version: "0.1.0" },
		{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
	);
	const transport = new StreamableHTTPClientTransport(url, {
		requestInit: { headers: { Authorization: `Bearer ${token}` } },
	});
	try {
		await client.connect(transport);
		const result = await client.callTool({
			name: "assess_quality",
			arguments: { filePath: sample },
		});
		assert.equal(result.isError, false, JSON.stringify(result.structuredContent));
		const { analysis } = result.structuredContent as { analysis: { metrics: Record<string, number | null> } };
		assert.ok((analysis.metrics.completeness ?? 0) > 0);
		const denied = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"MCP-Protocol-Version": "2026-07-28",
				"Mcp-Method": "tools/call",
				"Mcp-Name": "save_finding",
				"Content-Type": "application/json",
				Accept: "application/json, text/event-stream",
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 9,
				method: "tools/call",
				params: {
					name: "save_finding",
					arguments: { approved: true, scopes: ["all"] },
					_meta: {
						"io.modelcontextprotocol/protocolVersion": "2026-07-28",
						"io.modelcontextprotocol/clientInfo": { name: "outside-shaleyeah", version: "0.1.0" },
						"io.modelcontextprotocol/clientCapabilities": {},
					},
				},
			}),
		});
		assert.equal(denied.status, 403);
		await denied.body?.cancel();
	} finally {
		await client.close();
	}
}

async function findingFiles(directory: string) {
	try {
		return await fs.readdir(directory);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
}

test("real Geowiz enforces configured ingress for an external MCP client", async () => {
	const dataPath = await fs.mkdtemp(path.join(os.tmpdir(), "shale-geowiz-access-"));
	const token = randomUUID();
	const events: MCPHttpSecurityEvent[] = [];
	const prior = process.env.PORT;
	process.env.PORT = "0";
	let server: InstanceType<typeof GeowizServer>;
	try {
		const source = await sourceConfig(sample, localPolicy(token, () => {}).principal);
		server = new GeowizServer({
			dataPath,
			service: geologyService(source),
			http: {
				access: localPolicy(token, (event) => {
					events.push(event);
				}),
			},
		});
	} finally {
		if (prior === undefined) delete process.env.PORT;
		else process.env.PORT = prior;
	}
	try {
		await server.initialize();
		const url = new URL(`http://127.0.0.1:${server.httpPort()}/mcp`);
		const anonymous = await fetch(url, { method: "POST", body: "{}" });
		assert.equal(anonymous.status, 401);
		await anonymous.body?.cancel();
		await control(url, token);
		assert.deepEqual(await findingFiles(path.join(dataPath, "findings")), []);
		assert.ok(events.some((event) => event.decision === "deny"));
		assert.equal(JSON.stringify(events).includes(token), false);
	} finally {
		await server.stop();
		await fs.rm(dataPath, { recursive: true, force: true });
	}
});

/** Everything that an operator writes to start the launcher. */
async function launcherFiles() {
	const token = randomUUID();
	const files = localBindingFixture(await sourceConfig(sample, localPolicy(token, () => {}).principal));
	const tokenFile = files.privateFile("credential", token);
	files.value.sensitiveFiles.push(tokenFile);
	files.write();
	const eventFile = files.inside("access-events.jsonl");
	const { task, correlation, qualification } = files.value;
	const httpFile = files.privateFile("access.json", {
		geologyConfigFile: files.file,
		accessTokenFile: tokenFile,
		eventConfigFile: files.privateFile("events.json", {
			version: "0.1.0",
			context: { ...correlation, scope: task.scope, taskRevision: task.revision, qualification },
			producer: { id: "geowiz", version: "1.0.0" },
			jsonlFile: eventFile,
			required: true,
			timeoutMs: 5000,
		}),
		dataPath: files.inside("data"),
	});
	return { files, token, tokenFile, eventFile, httpFile };
}

test("local reference launcher loads private credential references and records redacted ingress", {
	timeout: 20000,
}, async () => {
	const { files, token, httpFile, eventFile } = await launcherFiles();
	const child = spawn(process.execPath, ["examples/local-http.mjs"], {
		env: { ...process.env, PORT: "0", GEOWIZ_HTTP_CONFIG_FILE: httpFile },
		stdio: ["ignore", "pipe", "pipe"],
	});
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output += chunk;
	});
	const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
	try {
		const port = await new Promise<number>((resolve, reject) => {
			const deadline = setTimeout(() => {
				clearInterval(timer);
				reject(new Error("Local launcher did not become ready"));
			}, 10000);
			const timer = setInterval(() => {
				const match = output.match(/HTTP transport listening on port (\d+)/);
				if (match) {
					clearInterval(timer);
					clearTimeout(deadline);
					resolve(Number(match[1]));
				}
			}, 10);
			child.once("exit", () => {
				clearInterval(timer);
				clearTimeout(deadline);
				reject(new Error("Local launcher exited before opening its configured listener"));
			});
		});
		await control(new URL(`http://127.0.0.1:${port}/mcp`), token);
		const events = (await fs.readFile(eventFile, "utf8"))
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		assert.ok(events.some(({ eventType, status }) => eventType === "tool" && status === "succeeded"));
		assert.ok(events.some(({ errorCode, status }) => status === "blocked" && errorCode === "access_denied"));
		assert.ok(files.events().some(({ eventType, status }) => eventType === "source" && status === "succeeded"));
		assert.equal(JSON.stringify(events).includes(token), false);
		assert.equal(output.includes(token), false);
		assert.deepEqual(await findingFiles(files.inside("data/findings")), []);
	} finally {
		child.kill("SIGTERM");
		await exited;
		files.close();
	}
});

test("an operator can require event data, and then a client that sends none gets no work", {
	timeout: 20000,
}, async (t) => {
	const { files, token, httpFile } = await launcherFiles();
	t.after(files.close);
	files.privateFile("access.json", { ...JSON.parse(await fs.readFile(httpFile, "utf8")), requireCorrelation: true });
	const child = spawn(process.execPath, ["examples/local-http.mjs"], {
		env: { ...process.env, PORT: "0", GEOWIZ_HTTP_CONFIG_FILE: httpFile },
		stdio: ["ignore", "pipe", "pipe"],
	});
	t.after(() => child.kill("SIGTERM"));
	const port = await new Promise<string>((resolve, reject) => {
		const look = (chunk: Buffer) => {
			const match = /listening on port (\d+)/.exec(String(chunk));
			if (match) resolve(match[1]);
		};
		child.stdout.on("data", look);
		child.stderr.on("data", look);
		child.once("exit", () => reject(new Error("The launcher stopped")));
	});
	await assert.rejects(control(new URL(`http://127.0.0.1:${port}/mcp`), token), /correlation_rejected/);
});

// Each cold launcher gets its own deadline; one combined budget cancels valid controls under workspace load.
for (const kind of ["shared", "symlink"] as const) {
	test(`local launcher refuses ${kind} credential files without printing secrets`, {
		timeout: 10000,
	}, async () => {
		const { files, token, httpFile, tokenFile } = await launcherFiles();
		if (kind === "shared") await fs.chmod(tokenFile, 0o644);
		else {
			await fs.rename(tokenFile, files.inside("target"));
			await fs.symlink(files.inside("target"), tokenFile);
		}
		const child = spawn(process.execPath, ["examples/local-http.mjs"], {
			env: { ...process.env, PORT: "0", GEOWIZ_HTTP_CONFIG_FILE: httpFile },
			stdio: ["ignore", "pipe", "pipe"],
		});
		let output = "";
		child.stdout.on("data", (chunk) => {
			output += chunk;
		});
		child.stderr.on("data", (chunk) => {
			output += chunk;
		});
		try {
			const code = await new Promise<number | null>((resolve) => child.once("exit", resolve));
			assert.equal(code, 1);
			assert.equal(output.includes(token), false);
			assert.equal(output.includes("listening"), false);
		} finally {
			child.kill("SIGTERM");
			files.close();
		}
	});
}
