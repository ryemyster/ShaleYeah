import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { taskFor } from "./geology-service.js";

/** The private files of one operator, as `GEOWIZ_CONFIG_FILE` expects them. A test changes `value` and writes again. */
export function localBindingFixture(connectorConfiguration: AnyConnectorConfiguration, review?: object) {
	const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "geowiz-binding-")));
	const inside = (name: string) => path.join(root, name);
	const privateFile = (name: string, value: unknown, mode = 0o600) => {
		writeFileSync(inside(name), typeof value === "string" ? value : JSON.stringify(value), { mode });
		return inside(name);
	};
	const directory = inside("state");
	mkdirSync(directory, { mode: 0o700 });
	const value = {
		version: "0.1.0",
		sourceAuthority: "operator-attested-export",
		qualification: "fixture",
		directory,
		auditFile: path.join(directory, "events.jsonl"),
		correlation: { runId: "geology-run", traceId: "1234567890abcdef1234567890abcdef" },
		task: taskFor(connectorConfiguration),
		connectorConfiguration,
		sourceOperations: ["read", "export"],
		localOperator: { uid: process.getuid?.() ?? 0, subjectId: connectorConfiguration.grant.subjectId },
		sensitiveFiles: [privateFile("secret", "fixture-secret-value")],
		...(review ? { review } : {}),
	};
	const file = inside("geology.json");
	const write = () => privateFile("geology.json", value);
	write();
	const events = () =>
		readFileSync(value.auditFile, "utf8")
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
	const close = () => rmSync(root, { recursive: true, force: true });
	return { root, inside, privateFile, value, file, write, events, close };
}
