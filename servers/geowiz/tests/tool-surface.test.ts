/**
 * Geowiz offers only tools with a working, reviewed path (#813).
 *
 * Earlier versions registered GIS, Access, document, seismic and ARIES tools whose
 * only server answer was `unsupported_capability`, and shipped processors that
 * returned hard-coded demo records. A model that sees a tool will try to use it,
 * so a tool that can only refuse wastes calls and invites made-up answers. Each
 * non-LAS format returns only as a reviewed format profile (#852).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createConnectorRuntime, operatorFileTransport, standardFormats } from "@shaleyeah/connectors";
import type { MCPHttpAccessConfig } from "@shaleyeah/sdk";
import { GeowizServer } from "../src/index.js";
import { sourceConfig } from "./fixtures/source-config.mjs";

const REMOVED_TOOLS = [
	"process_gis",
	"process_access_database",
	"process_document",
	"process_seismic_data",
	"process_aries_database",
];
// Demo strings the deleted processors used to return; none may ever reach a caller.
const DEMO_MARKERS = ["Demo Energy", "DLIS_DEMO_WELL", "Demo Company", "WITSML_WELL", "placeholder"];

async function connect(t: { after: (fn: () => Promise<void>) => void }, file: string) {
	const principal = {
		subjectId: "operator",
		customerId: "operator-demo",
		employeeId: "employee.geologist",
		scopes: ["mcp:connect", "geowiz:analyze", "source:read"],
	};
	const config = await sourceConfig(file, principal);
	if (file.endsWith(".csv")) {
		config.sources[0].format = "csv";
		config.sources[0].units = [{ field: "DEPT", unit: "FT", origin: "operator-declared" }];
	}
	// Counts connector audit records, so a test can prove a call never reached the source.
	const sourceEvents: unknown[] = [];
	const sources = createConnectorRuntime(config, {
		audit: async (event) => {
			sourceEvents.push(event);
		},
		transports: [operatorFileTransport],
		formats: standardFormats,
		currentGrant: async () => config.grant,
	});
	const token = randomBytes(32).toString("base64url");
	const access: MCPHttpAccessConfig = {
		mode: "local",
		accessToken: token,
		allowedHosts: ["127.0.0.1"],
		principal,
		policy: {
			id: "fixture",
			version: "r1",
			connectionScopes: ["mcp:connect"],
			toolScopes: Object.fromEntries(
				["process_well_logs", "assess_quality", ...REMOVED_TOOLS].map((name) => [name, ["geowiz:analyze"]]),
			),
			resourceScopes: {},
		},
		audit: () => {},
	};
	const prior = process.env.PORT;
	process.env.PORT = "0";
	const server = new GeowizServer({
		dataPath: path.join(path.dirname(file), "data"),
		sourceRuntime: sources,
		http: { access },
	});
	if (prior === undefined) delete process.env.PORT;
	else process.env.PORT = prior;
	const client = new Client(
		{ name: "tool-surface", version: "0.1.0" },
		{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
	);
	await server.initialize();
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.httpPort()}/mcp`), {
			requestInit: { headers: { Authorization: `Bearer ${token}` } },
		}),
	);
	t.after(async () => {
		await client.close();
		await server.stop();
	});
	return { client, sourceEvents };
}

async function workspace(t: { after: (fn: () => Promise<void>) => void }) {
	const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-tool-surface-")));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	return directory;
}

test("Geowiz lists no tool whose only behavior is to refuse, and no unsupported format option", async (t) => {
	const directory = await workspace(t);
	const input = path.join(directory, "approved.las");
	await fs.copyFile(new URL("sample-files/sample.las", import.meta.url), input);
	const { client } = await connect(t, input);
	const tools = (await client.listTools()).tools;
	const names = tools.map((tool) => tool.name);
	for (const removed of REMOVED_TOOLS) assert.ok(!names.includes(removed), removed);
	for (const supported of ["analyze_formation", "process_well_logs", "assess_quality"])
		assert.ok(names.includes(supported), supported);

	const schema = (name: string, field: string) =>
		(tools.find((tool) => tool.name === name)?.inputSchema.properties as Record<string, { enum?: string[] }>)[field];
	assert.deepEqual(schema("process_well_logs", "format").enum, ["auto", "las"]);
	assert.deepEqual(schema("assess_quality", "dataType").enum, ["las"]);
});

test("a non-LAS source returns unsupported_capability and never demo data", async (t) => {
	const directory = await workspace(t);
	const input = path.join(directory, "approved.csv");
	await fs.writeFile(input, "DEPT,GR\n1000,50\n1000.5,52\n");
	const { client, sourceEvents } = await connect(t, input);
	for (const [name, args] of [
		["process_well_logs", { filePath: input, format: "auto" }],
		["assess_quality", { filePath: input, dataType: "las" }],
	] as const) {
		const result = await client.callTool({ name, arguments: args });
		assert.equal(result.isError, true, name);
		assert.equal((result.structuredContent?.sourceError as { code: string }).code, "unsupported_capability");
		const text = JSON.stringify(result);
		for (const marker of DEMO_MARKERS) assert.ok(!text.includes(marker), `${name} leaked ${marker}`);
	}
	// The refusal comes after a real, audited read: the bytes were checked, not the file name.
	assert.ok(sourceEvents.length > 0);
});

test("an unsupported format option is rejected by the tool schema before any source read", async (t) => {
	const directory = await workspace(t);
	const input = path.join(directory, "approved.las");
	await fs.copyFile(new URL("sample-files/sample.las", import.meta.url), input);
	const { client, sourceEvents } = await connect(t, input);
	for (const [name, args] of [
		["process_well_logs", { filePath: input, format: "dlis" }],
		["assess_quality", { filePath: input, dataType: "seismic" }],
	] as const) {
		const outcome = await client.callTool({ name, arguments: args }).then(
			(result) => result.isError,
			() => true,
		);
		assert.equal(outcome, true, `${name} accepted an unsupported option`);
	}
	assert.deepEqual(sourceEvents, [], "schema rejection must happen before the connector reads anything");
});
