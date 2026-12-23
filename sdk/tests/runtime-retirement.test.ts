import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import * as sdk from "../src/index.js";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const retiredModules = [
	"contracts",
	"async-job",
	"runtime",
	"compensation",
	"context-store",
	"agent-loop",
	"file-utils",
	"service",
	// 0.5.0 (#813): unused file-integration placeholders and the parsers only they called.
	"file-integration",
	"file-detector",
	"parsers/las-parser",
	"parsers/gis-parser",
	"parsers/excel-parser",
	"parsers/segy-parser",
	// 0.5.0 (#1039): a second domain model that nothing read.
	"canonical-model",
	"mutual-exclusivity",
];
const retiredExports = [
	"AgentAutonomyLevelSchema",
	"AgentAutonomyLevel",
	"ToolTypeSchema",
	"StandaloneToolType",
	"ModelRequirementSchema",
	"ModelRequirement",
	"ApprovalModeSchema",
	"ApprovalMode",
	"AgentPersonaSchema",
	"AgentPersona",
	"AgentProviderRequirementSchema",
	"AgentProviderRequirement",
	"AgentToolManifestSchema",
	"AgentToolManifest",
	"ToolChainSchema",
	"ToolChain",
	"AgentManifestSchema",
	"AgentManifest",
	"ModelBindingSchema",
	"ModelBinding",
	"EvalPolicySchema",
	"EvalPolicy",
	"HitlPolicySchema",
	"HitlPolicy",
	"MemoryPolicySchema",
	"MemoryPolicy",
	"McpServerConnectionSchema",
	"McpServerConnection",
	"DataConnectorSchema",
	"DataConnector",
	"AgentRuntimeConfigSchema",
	"AgentRuntimeConfig",
	"DiscoveryLevel",
	"AgentHealth",
	"HumanApproval",
	"HumanApprovalChallenge",
	"EvalResult",
	"SessionIdentity",
	"AgentExecutionRequest",
	"AgentExecutionMetadata",
	"AgentExecutionResult",
	"AgentRuntime",
	"AgentDiscoverySummary",
	"AgentToolSummary",
	"AuditLogEntry",
	"AuditLogger",
	"AsyncJobPollResult",
	"AsyncJobPoller",
	"ASYNC_THRESHOLD_MS",
	"ASYNC_POLL_INTERVAL_MS",
	"defaultAsyncJobPoller",
	"StandaloneToolHandlerContext",
	"StandaloneToolHandler",
	"LocalAgentRuntimeOptions",
	"LocalAgentRuntime",
	"redactSensitive",
	"CompensationFn",
	"CompensationRegistry",
	"ContextStore",
	"AgentTaskLoopOptions",
	"runAgentTask",
	"buildAgentTranscript",
	"parseAgentJsonResponse",
	"FileUtils",
	"AgentEndpointContract",
	"LocalAgentEndpoint",
	"FileIntegrationManager",
	"FileFormatDetector",
	"FileMetadata",
	"ValidationResult",
	"ParsedFileResult",
	"FileFormatSupport",
	"FormationSchema",
	"Formation",
	"EconomicsSchema",
	"Economics",
	"ProductionSchema",
	"Production",
	"RiskProfileSchema",
	"RiskProfile",
	"DecisionSchema",
	"Decision",
	"CanonicalSection",
	"WellAnalysisContextSchema",
	"WellAnalysisContext",
	"ServerUtils",
	"editDistance",
	"fuzzyMatch",
	"GeologicalAnalysis",
	"EconomicAnalysis",
	"DeclineCurveAnalysis",
	"InvestmentDecision",
	"MarketResearch",
	"RiskAssessment",
	"MCPAnalysisResult",
	"InvestmentCriteria",
	"BidStrategy",
	"PortfolioFit",
	"AnalysisInputs",
	"PortfolioAsset",
	"checkMutualExclusivity",
	"buildMutualExclusivityError",
	"ToolResponseEnvelope",
	"wrapWithGuiUrl",
];
const supported = [
	"MCPServer",
	"ServerFactory",
	"callLLM",
	"ModelProviderError",
	"createModelRuntime",
	"EmployeeReviewWorkflow",
	"createQualificationGuard",
	"readPrivateJson",
	"createJsonlSink",
	"normalizeIdentifier",
];
async function missing(file: string) {
	await assert.rejects(fs.access(file), { code: "ENOENT" }, file);
}
async function temporary(t: { after: (fn: () => Promise<void>) => void }) {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "sdk-retirement-"));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	return directory;
}

test("supported MCP, model, review, source and domain interfaces survive runtime retirement", () => {
	for (const name of supported) assert.ok(Object.hasOwn(sdk, name), name);
});

test("each breaking SDK release retires its legacy surface with an explicit consumer migration", async () => {
	const manifest = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
	assert.equal(manifest.version, "0.5.0");
	// Parsing dependencies leave with the parsers; servers declare their own format libraries.
	for (const name of ["@turf/turf", "exceljs", "shapefile", "xml2js"])
		assert.equal(Object.hasOwn(manifest.dependencies, name), false, name);
	assert.doesNotMatch(await fs.readFile(path.join(root, "src/mcp-server.ts"), "utf8"), /fileManager/);
	const migration = await fs.readFile(path.join(root, "MIGRATION.md"), "utf8");
	for (const name of retiredExports) {
		assert.equal(Object.hasOwn(sdk, name), false, name);
		assert.ok(migration.includes(name), `Missing public disposition: ${name}`);
	}
	for (const name of retiredModules) await missing(path.join(root, "src", `${name}.ts`));
	for (const name of [
		"agent-loop.test.ts",
		"async-job.test.ts",
		"runtime-identity.test.ts",
		"performance-hints.test.ts",
		"fixtures/json-fence-stress.ts",
	])
		await missing(path.join(root, "tests", name));
	await missing(path.resolve(root, "../scripts/add-perf-hints.mjs"));
	assert.match(migration, /0\.3\.0/);
	assert.match(migration, /0\.4\.0/);
	assert.match(migration, /0\.5\.0/);
});

test("the actual SDK build removes orphaned JS, declarations and maps while preserving adjacent files", {
	timeout: 60000,
}, async (t) => {
	const directory = await temporary(t),
		fixture = path.join(directory, "sdk");
	await fs.mkdir(fixture);
	for (const name of ["src", "package.json", "tsconfig.json"])
		await fs.cp(path.join(root, name), path.join(fixture, name), { recursive: true });
	try {
		await fs.cp(path.join(root, "scripts"), path.join(fixture, "scripts"), { recursive: true });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	// Dependency links support this build fixture; existing extraction jobs prove independent installation.
	await fs.symlink(path.resolve(root, "../node_modules"), path.join(directory, "node_modules"), "dir");
	await fs.symlink(path.join(root, "node_modules"), path.join(fixture, "node_modules"), "dir");
	await fs.mkdir(path.join(fixture, "dist"));
	const names = [...retiredModules, "orphaned-output-control"];
	for (const name of names)
		for (const suffix of [".js", ".d.ts", ".js.map", ".d.ts.map"]) {
			const stale = path.join(fixture, "dist", `${name}${suffix}`);
			await fs.mkdir(path.dirname(stale), { recursive: true });
			await fs.writeFile(stale, "stale generated output");
		}
	const adjacent = path.join(directory, "keep.txt");
	await fs.writeFile(adjacent, "keep");
	await run("pnpm", ["build"], { cwd: fixture, timeout: 45000 });
	await fs.access(path.join(fixture, "dist/index.js"));
	for (const name of names)
		for (const suffix of [".js", ".d.ts", ".js.map", ".d.ts.map"])
			await missing(path.join(fixture, "dist", `${name}${suffix}`));
	assert.equal(await fs.readFile(adjacent, "utf8"), "keep");
	await fs.writeFile(path.join(fixture, "src/invalid-control.ts"), 'const value: number = "invalid";\n');
	await assert.rejects(run("pnpm", ["build"], { cwd: fixture, timeout: 45000 }), (error: unknown) => {
		assert.match((error as { stdout: string }).stdout, /TS2322/);
		return true;
	});
	await missing(path.join(fixture, "dist/index.js"));
});

test("a missing compiler fails the build without retaining the previous output", async (t) => {
	const directory = await temporary(t);
	await fs.cp(path.join(root, "scripts"), path.join(directory, "scripts"), { recursive: true });
	await fs.copyFile(path.join(root, "package.json"), path.join(directory, "package.json"));
	await fs.mkdir(path.join(directory, "dist"));
	await fs.writeFile(path.join(directory, "dist/index.js"), "stale previous build");
	await assert.rejects(
		run(process.execPath, [path.join(directory, "scripts/build.mjs")], {
			cwd: directory,
			env: { PATH: process.env.PATH ?? "" },
			timeout: 10000,
		}),
		(error: unknown) => {
			assert.match((error as { stderr: string }).stderr, /MODULE_NOT_FOUND/);
			return true;
		},
	);
	await missing(path.join(directory, "dist/index.js"));
});

test("the real packed SDK excludes retired binaries and loads supported exports with declared dependency fixtures", {
	timeout: 60000,
}, async (t) => {
	const directory = await temporary(t);
	const manifest = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
	await run("pnpm", ["pack", "--pack-destination", directory], { cwd: root, timeout: 30000 });
	const archive = path.join(directory, `shaleyeah-sdk-${manifest.version}.tgz`);
	const { stdout } = await run("tar", ["-tzf", archive]);
	const entries = stdout.trim().split("\n");
	assert.ok(entries.includes("package/dist/index.js"));
	assert.ok(entries.includes("package/dist/index.d.ts"));
	assert.ok(entries.includes("package/MIGRATION.md"));
	for (const name of retiredModules)
		for (const suffix of [".js", ".d.ts", ".js.map", ".d.ts.map"])
			assert.equal(entries.includes(`package/dist/${name}${suffix}`), false, `${name}${suffix}`);
	await run("tar", ["-xzf", archive, "-C", directory]);
	const installed = path.join(directory, "package");
	const packed = JSON.parse(await fs.readFile(path.join(installed, "package.json"), "utf8"));
	assert.equal(packed.version, "0.5.0");
	for (const name of Object.keys(packed.dependencies)) {
		const destination = path.join(installed, "node_modules", name);
		await fs.mkdir(path.dirname(destination), { recursive: true });
		await fs.symlink(await fs.realpath(path.join(root, "node_modules", name)), destination, "dir");
	}
	const loaded = await import(pathToFileURL(path.join(installed, "dist/index.js")).href);
	for (const name of supported) assert.ok(Object.hasOwn(loaded, name), name);
	for (const name of retiredExports) assert.equal(Object.hasOwn(loaded, name), false, name);
});
