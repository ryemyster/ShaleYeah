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
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { standardFormats } from "@shaleyeah/connectors";
import { connectedServer, principal } from "./fixtures/connected-server.js";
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

async function connect(t: Parameters<typeof connectedServer>[0], file: string) {
	const config = await sourceConfig(file, principal);
	if (file.endsWith(".csv")) {
		config.sources[0].format = "csv";
		config.sources[0].units = [{ field: "DEPT", unit: "FT", origin: "operator-declared" }];
	}
	return connectedServer(t, config, standardFormats, ["process_well_logs", "assess_quality", ...REMOVED_TOOLS]);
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
		(
			tools.find((tool) => tool.name === name)?.inputSchema.properties as
				| Record<string, { enum?: string[] }>
				| undefined
		)?.[field];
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
		assert.equal(
			(result.structuredContent?.sourceError as { code: string } | undefined)?.code,
			"unsupported_capability",
		);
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

test("no tool offers or silently accepts an input that it does not use", async (t) => {
	const directory = await workspace(t);
	const input = path.join(directory, "approved.las");
	await fs.copyFile(new URL("sample-files/sample.las", import.meta.url), input);
	const { client, sourceEvents } = await connect(t, input);
	const { tools } = await client.listTools();
	// Until #1039 these did nothing, and a name came back as a match of 1.0 that nobody had compared.
	const unused = {
		analyze_formation: { analysisType: "basic", formationName: "Wolfcamp", formationId: "f1", matchThreshold: 0.8 },
		process_well_logs: { qualityAssessment: true, wellName: "Another well", wellId: "w1", matchThreshold: 0.8 },
	};
	for (const [name, inputs] of Object.entries(unused)) {
		const offered = Object.keys(tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {});
		for (const [field, value] of Object.entries(inputs)) {
			assert.ok(!offered.includes(field), `${name} offers ${field}`);
			const refused = await client.callTool({ name, arguments: { filePath: input, [field]: value } }).then(
				(result) => result.isError,
				() => true,
			);
			assert.equal(refused, true, `${name} ignored ${field}`);
		}
	}
	assert.deepEqual(sourceEvents, []);
});
