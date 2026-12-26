// Fixture diagnostics identify the failing boundary without returning private values.
import fs from "node:fs/promises";
import { loadHostModels } from "@shaleyeah/sdk";
import { loadGeologyBinding } from "@shaleyeah/server-geowiz/dist/configuration.js";

const settings = JSON.parse(await fs.readFile(process.argv[2], "utf8"));
for (const [stage, check] of [
	["models", async () => loadHostModels("GEOWIZ")],
	["sources", async () => (await loadGeologyBinding(settings.geologyConfigFile)).close()],
]) {
	try {
		await check();
		console.log(`${stage}: passed`);
	} catch (error) {
		console.log(`${stage}: ${error.code ?? error.message ?? "blocked"} ${JSON.stringify(error.issues ?? [])}`);
	}
}
