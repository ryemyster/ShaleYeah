import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// Explicit offline source declarations for real protected-server controls.
export async function sourceConfig(file, principal) {
	const records = JSON.parse(await fs.readFile(new URL("connector-records.json", import.meta.url), "utf8"));
	const config = records.configuration;
	const now = new Date();
	config.workspaceRoot = await fs.realpath(path.dirname(file));
	config.scope = { ...config.scope, customerId: principal.customerId, employeeId: principal.employeeId };
	config.manifest.owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	config.grant = { ...config.grant, subjectId: principal.subjectId, scope: { ...config.scope }, expiresAt: new Date(now.getTime() + 86400000).toISOString() };
	config.sources[0].locator = path.basename(file);
	config.sources[0].evidence.hash.value = createHash("sha256").update(await fs.readFile(file)).digest("hex");
	config.sources[0].evidence.asOf = now.toISOString();
	return config;
}

/** The same declaration in configuration 0.2.0, which every format but LAS and CSV needs. */
export async function pluggableSourceConfig(file, principal, format, units) {
	const { adapterRef: _adapter, workspaceRoot, credentialRef: _none, ...shared } = await sourceConfig(file, principal);
	Object.assign(shared.sources[0], { format, units });
	return {
		...shared,
		contractVersion: "0.2.0",
		manifest: { ...shared.manifest, contractVersion: "0.2.0", formats: [format] },
		transport: { ref: { id: "operator-file", version: "0.1.0" }, settings: { workspaceRoot } },
		auth: null,
	};
}
