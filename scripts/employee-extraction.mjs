/** Builds one employee and its server as an outside operator would get them: from their own source, wheels and
 * archives, without this repository around them. Every server names its parts in `scripts/check-extraction.mjs`. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { failureOutput, qualifyInstalledHttp, standaloneTestEnvironment } from "./qualification-installed-http.mjs";

/** Runs the employee's own tests on its installed wheel. They run beside the environment and not in the source, because
 * Python prefers an `app` folder in the current one: a file missing from the wheel would stay unnoticed. */
export async function testInstalledEmployee({ run, python, home, agentSource }) {
	for (const name of await fs.readdir(agentSource)) if (!["app", "dist", ".venv"].includes(name))
		await fs.cp(path.join(agentSource, name), path.join(home, name), { recursive: true });
	const installed = (await run(python, ["-I", "-c", "from importlib.util import find_spec; print(find_spec('app').submodule_search_locations[0])"], home)).trim();
	assert.ok(path.relative(await fs.realpath(home), await fs.realpath(installed)).startsWith(".venv/"), "The installed employee is required");
	// The tests of the project's shape look for the application here, and find the installed one.
	await fs.symlink(installed, path.join(home, "app"));
	await run(python, ["-m", "pytest", "-q", "--cov=app", "--cov-fail-under=90"], home);
}

/** Runs independent parts at the same time, lets all of them end, and then fails with every reason. */
export async function together(parts) {
	const failed = (await Promise.allSettled(parts.map((part) => part()))).filter(({ status }) => status === "rejected");
	if (failed.length) throw new Error(failed.map(({ reason }) => reason instanceof Error ? reason.message : String(reason)).join("\n\n"));
}

/** `unit` is the role's short name in CI, `prefix` starts the settings of its tests, `service` is a compiled file that
 * proves which archive was installed, and `label` is the employee's name for people. */
export async function checkExtraction({ unit, server, agent, runtime, serverClass, service, prefix, label }) {
	const agentName = agent.replaceAll("-", "_");
	const repo = fileURLToPath(new URL("../", import.meta.url)), packageRoot = path.join(repo, "servers", server);
	const reportIndex = process.argv.indexOf("--report"), keepIndex = process.argv.indexOf("--bundle");
	assert.ok(reportIndex >= 2 && process.argv[reportIndex + 1], "Supply --report METADATA_FILE");
	const destination = path.resolve(process.argv[reportIndex + 1]);
	const root = keepIndex >= 2 ? path.resolve(process.argv[keepIndex + 1]) : await fs.mkdtemp(path.join(os.tmpdir(), `${unit}-extracted-`));
	const controls = [], artifacts = {}, overrides = {};
	const env = standaloneTestEnvironment(Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(`${prefix}_`) && !/^PYTHON(?:PATH|HOME)/.test(name))));
	const passed = (id) => { controls.push({ id, status: "passed" }); console.log(`Extraction: ${id}`); };
	const hash = async (file) => createHash("sha256").update(await fs.readFile(file)).digest("hex");
	async function run(command, args, cwd = repo, extra = {}) {
		return new Promise((resolve, reject) => {
			const child = spawn(command, args, { cwd, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
			let output = "";
			const timer = setTimeout(() => child.kill("SIGKILL"), 600000);
			for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes) => { if (output.length < 1_000_000) output += bytes.toString(); });
			child.once("error", (error) => { clearTimeout(timer); reject(error); });
			child.once("close", (code) => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(`${command} failed (${code}):\n${failureOutput(output)}`)); });
		});
	}
	async function copyFrom(from, name, to) {
		await fs.cp(path.join(from, name), to, { recursive: true,
			filter: (file) => !/\/(?:node_modules|dist|extraction|__pycache__|\.venv|\.pytest_cache|\.ruff_cache)(?:\/|$)/.test(file) });
	}
	try {
		await fs.mkdir(root, { recursive: true, mode: 0o700 });
		assert.equal((await fs.readdir(root)).length, 0, "An empty owned destination is required");
		for (const name of ["npm", "source", "tool", "wheels", "employee", "source-agent", "checks/fixtures"]) await fs.mkdir(path.join(root, name), { recursive: true });
		for (const part of ["contracts", "connectors", "sdk", `servers/${server}`]) {
			const folder = path.join(repo, part);
			// A file of an earlier build must not enter an archive.
			await fs.rm(path.join(folder, "dist"), { recursive: true, force: true });
			await run("pnpm", ["build"], folder);
			await run("pnpm", ["pack", "--pack-destination", path.join(root, "npm")], folder);
			const manifest = JSON.parse(await fs.readFile(path.join(folder, "package.json"), "utf8"));
			artifacts[manifest.name] = path.join(root, "npm", `${manifest.name.replace(/^@/, "").replaceAll("/", "-")}-${manifest.version}.tgz`);
			for (const [name, spec] of Object.entries(manifest.dependencies ?? {})) if (!spec.startsWith("workspace:"))
				overrides[name] = JSON.parse(await fs.readFile(path.join(folder, "node_modules", name, "package.json"), "utf8")).version;
		}
		const archive = artifacts[`@shaleyeah/server-${server}`], entries = (await run("tar", ["-tzf", archive])).trim().split("\n");
		for (const entry of entries) assert.ok(/^package\/(?:(?:package.json|LICENSE|README.md)$|(?:dist|examples|docs)\/)/.test(entry), `Unexpected archive entry ${entry}`);
		passed("archive-allowlist");
		for (const part of ["contracts", "evaluations", "sdk/python", "sdk/employee"])
			await run("uv", ["build", "--wheel", "--out-dir", path.join(root, "wheels")], path.join(repo, part));
		const employeeRoot = path.join(repo, "agents", agent), agentSource = path.join(root, "source-agent");
		for (const name of ["app", "tests", "examples", "pyproject.toml", "LICENSE", "README.md", "docs", "agents-cli-manifest.yaml", ".agents-cli-spec.md"])
			await copyFrom(employeeRoot, name, path.join(agentSource, name));
		let sources = false;
		const pyproject = (await fs.readFile(path.join(agentSource, "pyproject.toml"), "utf8")).split("\n").filter((line) => {
			if (line.startsWith("[")) sources = line.trim() === "[tool.uv.sources]";
			return !sources;
		}).join("\n");
		await fs.writeFile(path.join(agentSource, "pyproject.toml"), pyproject);
		await run("uv", ["build", "--wheel", "--out-dir", path.join(root, "wheels")], agentSource);
		// The standalone source lock selects declared dependency wheels, not sibling
		// authoring trees. Seed registry resolutions from the reviewed employee lock.
		await fs.copyFile(path.join(employeeRoot, "uv.lock"), path.join(agentSource, "uv.lock"));
		const wheelFiles = await fs.readdir(path.join(root, "wheels"));
		const wheelSources = ["shaleyeah-contracts", "shaleyeah-evaluations", "shaleyeah-mcp-client", "shaleyeah-employee-runtime"].map((name) => {
			const file = wheelFiles.find((file) => file.startsWith(name.replaceAll("-", "_") + "-"));
			assert.ok(file, `Missing declared wheel ${name}`);
			return `${name} = { path = "../wheels/${file}" }`;
		});
		await fs.appendFile(path.join(agentSource, "pyproject.toml"), `\n[tool.uv.sources]\n${wheelSources.join("\n")}\n`);
		await run("uv", ["lock", "--python", "3.12"], agentSource);
		await copyFrom(employeeRoot, "tests/eval", path.join(root, "checks/eval"));
		for (const step of ["context-step.py", "service-step.py", "improvement-step.py"])
			await fs.copyFile(path.join(employeeRoot, "tests/fixtures", step), path.join(root, "checks/fixtures", step));
		await fs.copyFile(path.join(repo, "scripts/qualification-generic-client.mjs"), path.join(root, "checks/generic-client.mjs"));
		const code = (await run("git", ["rev-parse", "HEAD"])).trim();
		for (const [part, name] of [[`agents/${agent}`, "employee"], ["evaluations", "tool"]]) {
			const requirements = path.join(root, `requirements-${name}.txt`);
			await run("uv", ["export", "--locked", "--no-dev", "--no-emit-local", "--output-file", requirements], path.join(repo, part));
			const venv = path.join(root, name, ".venv"), python = path.join(venv, "bin/python");
			await run("uv", ["venv", "--python", "3.12", venv]);
			await run("uv", ["pip", "install", "--python", python, "--require-hashes", "-r", requirements]);
			const wheels = (await fs.readdir(path.join(root, "wheels"))).filter((file) => file.endsWith(".whl") &&
				(name === "employee" || /shaleyeah_(contracts|evaluations)-/.test(file)));
			await run("uv", ["pip", "install", "--python", python, "--no-deps", ...wheels.map((file) => path.join(root, "wheels", file))]);
			await run("uv", ["pip", "check", "--python", python]);
		}
		const employeePython = path.join(root, "employee/.venv/bin/python");
		await run(employeePython, ["-I", "-c", `from app.agent import root_agent; from app.context_runtime import ${runtime}; assert root_agent.name == '${agentName}'; assert not root_agent.sub_agents`], root);
		await run(path.join(root, "tool/.venv/bin/python"), ["-I", "-c", "import importlib.util; import shaleyeah_evaluations; assert importlib.util.find_spec('app') is None"], root);
		await run("uv", ["pip", "install", "--python", employeePython, "pytest>=9,<10", "pytest-asyncio>=1,<2", "pytest-cov>=7,<8"]);
		const testEnv = Object.fromEntries(Object.entries({
			TEST_PYTHON: employeePython,
			CONTEXT_STEP: path.join(root, "checks/fixtures/context-step.py"),
			SERVICE_STEP: path.join(root, "checks/fixtures/service-step.py"),
			IMPROVEMENT_STEP: path.join(root, "checks/fixtures/improvement-step.py"),
			QUALIFICATION_SCRIPT: path.join(root, "checks/eval/run_fixture_evals.py"),
			TEST_CODE_REVISION: code,
		}).map(([name, value]) => [`${prefix}_${name}`, value]));
		const source = path.join(root, "source");
		for (const name of ["src", "tests", "examples", "docs", "README.md", "package.json", "tsconfig.json", "biome.json", "LICENSE"]) await copyFrom(packageRoot, name, path.join(source, name));
		await fs.mkdir(path.join(source, "vendor"));
		const manifest = JSON.parse(await fs.readFile(path.join(source, "package.json"), "utf8"));
		for (const name of ["@shaleyeah/contracts", "@shaleyeah/connectors", "@shaleyeah/sdk"]) {
			await fs.copyFile(artifacts[name], path.join(source, "vendor", path.basename(artifacts[name])));
			manifest.dependencies[name] = `file:vendor/${path.basename(artifacts[name])}`;
		}
		for (const name of Object.keys(manifest.devDependencies))
			manifest.devDependencies[name] = JSON.parse(await fs.readFile(path.join(packageRoot, "node_modules", name, "package.json"), "utf8")).version;
		for (const name of Object.keys(manifest.dependencies)) if (overrides[name]) manifest.dependencies[name] = overrides[name];
		manifest.overrides = overrides;
		await fs.writeFile(path.join(source, "package.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
		const tool = path.join(root, "tool");
		await fs.writeFile(path.join(tool, "package.json"), JSON.stringify({ private: true, type: "module", overrides,
			devDependencies: { tsx: manifest.devDependencies.tsx, typescript: manifest.devDependencies.typescript }, dependencies: { "@modelcontextprotocol/client": manifest.devDependencies["@modelcontextprotocol/client"], ...Object.fromEntries(Object.entries(artifacts).map(([name, file]) => [name, `file:${path.relative(tool, file)}`])) } }));
		await run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], tool);
		await fs.cp(path.join(source, "tests"), path.join(tool, "tests"), { recursive: true });
		for (const [directory, up] of [[path.join(tool, "tests"), "../"], [path.join(tool, "tests/fixtures"), "../../"]]) {
			for (const name of await fs.readdir(directory)) if (name.endsWith(".ts")) {
				const file = path.join(directory, name), text = await fs.readFile(file, "utf8");
				await fs.writeFile(file, text.replaceAll(`${up}src/`, `${up}node_modules/@shaleyeah/server-${server}/dist/`));
			}
		}
		const installed = path.join(tool, "node_modules/@shaleyeah", `server-${server}`);
		for (const name of ["dist", "examples"]) await fs.cp(path.join(installed, name), path.join(tool, name), { recursive: true });
		assert.equal(await hash(path.join(installed, `dist/${service}.js`)), await hash(path.join(packageRoot, `dist/${service}.js`)));
		await fs.copyFile(path.join(packageRoot, "tests/extraction/pair-fixture.ts"), path.join(tool, "tests/pair-fixture.ts"));
		await run(process.execPath, ["--import", "tsx", "tests/pair-fixture.ts", path.join(root, "pair")], tool);
		const suite = (await fs.readdir(path.join(tool, "tests"))).filter((name) => name.endsWith(".test.ts")).map((name) => path.join("tests", name));
		// Each part keeps about one processor core busy, and none changes what another reads.
		await together([
			async () => {
				await testInstalledEmployee({ run, python: employeePython, home: path.join(root, "employee"), agentSource });
				passed("installed-employee"); passed("external-mcp");
			},
			async () => {
				// The server's tests run in the repository and on the installed package. Here they would prove nothing about the product (#1210).
				await run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], source);
				for (const command of ["build", "type-check", "lint"]) await run("npm", ["run", command], source);
				passed("clean-source-build");
			},
			async () => {
				await run(process.execPath, ["--import", "tsx", "--test", "--test-concurrency=1", ...suite], tool, testEnv);
				passed("installed-tool"); passed("generic-mcp"); passed("actual-output-grading");
				passed("source-context-review-restart"); passed("source-revocation"); passed("installed-exact-qualification");
			},
			async () => {
				await qualifyInstalledHttp({
					repo, root, unit, server, agent, tool, installed, destination,
					codeRevision: code, testEnv, run,
				});
				passed("installed-http-native-review-restart");
			},
		]);
		await run("npm", ["ci", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund"], tool);
		await run(process.execPath, ["--input-type=module", "-e", `await import("@modelcontextprotocol/client"); await import("@modelcontextprotocol/client/stdio"); const { ${serverClass} } = await import("@shaleyeah/server-${server}"); const server = new ${serverClass}(); await server.stop()`], tool);
		passed("production-independent-client");
		const report = { schemaVersion: "0.1.0", status: "passed", qualification: "fixture", professionalAcceptance: false,
			codeRevision: code, unit: server, controls, artifactSha256: await hash(archive), productionLockSha256: await hash(path.join(tool, "package-lock.json")),
			employeeArtifactSha256: await hash(path.join(root, "wheels", (await fs.readdir(path.join(root, "wheels"))).find((file) => file.startsWith(`shaleyeah_${agentName}_adk-`)))),
			employeeLockSha256: await hash(path.join(root, "requirements-employee.txt")), verifierLockSha256: await hash(path.join(root, "requirements-tool.txt")) };
		await fs.writeFile(path.join(root, "manifest.json"), JSON.stringify(report, null, 2));
		await fs.writeFile(path.join(root, ".dockerignore"), "**\n!npm/\n!npm/**\n!wheels/\n!wheels/**\n!requirements-*.txt\n!tool/\n!tool/package.json\n!tool/package-lock.json\n");
		await fs.mkdir(path.dirname(destination), { recursive: true }); await fs.writeFile(destination, JSON.stringify(report, null, 2));
		console.log(`${label} extraction passed: independent source and installed pair; fixture evidence only`);
	} catch (error) {
		await fs.mkdir(path.dirname(destination), { recursive: true }); await fs.writeFile(destination, JSON.stringify({ schemaVersion: "0.1.0", status: "blocked", qualification: "fixture", professionalAcceptance: false, controls, failures: ["extraction_failed"] }));
		console.error(error instanceof Error ? error.message : `${label} extraction failed`); process.exitCode = 1;
	} finally { if (keepIndex < 2) await fs.rm(root, { recursive: true, force: true }); }
}
