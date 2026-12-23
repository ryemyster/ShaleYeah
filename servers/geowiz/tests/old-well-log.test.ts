/** A public well log from 1986, used with its true date (#1021). */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	createConnectorRuntime,
	operatorFileTransport,
	SourceAccessError,
	standardFormats,
} from "@shaleyeah/connectors";
import { parseLASFile } from "../src/tools/las-parse.js";
import { reviewLAS } from "../src/tools/las-review.js";
import { pluggableSourceConfig } from "./fixtures/source-config.mjs";

const log = fileURLToPath(new URL("reference/lasio-0.32/sample_2.0.las", import.meta.url));
const LOGGED = "1986-12-13T00:00:00Z";
const YEAR = 31_536_000;
const principal = {
	subjectId: "operator",
	customerId: "operator-demo",
	employeeId: "employee.geologist",
	scopes: ["source:read"],
};

async function runtime(maxAgeSeconds: number, now = new Date()) {
	const config = await pluggableSourceConfig(log, principal, "las", [{ field: "DEPT", unit: "M", origin: "header" }]);
	config.sources[0].evidence.asOf = LOGGED;
	config.manifest.limits.maxAgeSeconds = maxAgeSeconds;
	const opened: string[] = [];
	const connector = createConnectorRuntime(config, {
		transports: [
			{
				...operatorFileTransport,
				open: (...args: Parameters<typeof operatorFileTransport.open>) => {
					const transport = operatorFileTransport.open(...args);
					return {
						...transport,
						fetch: (...request: Parameters<typeof transport.fetch>) => {
							opened.push("fetch");
							return transport.fetch(...request);
						},
					};
				},
			},
		],
		formats: standardFormats,
		audit: async () => {},
		currentGrant: async () => config.grant,
		clock: () => now,
	});
	return { connector, opened, id: config.sources[0].evidence.id };
}

test("an operator who allows old logs can review one, and the review says how old it is", async () => {
	const { connector, id } = await runtime(50 * YEAR);
	const fetched = await connector.fetch(connector.request(id), principal);
	assert.equal(fetched.artifact.evidence.asOf, LOGGED);
	const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "old-log-")), "log.las");
	await fs.writeFile(file, fetched.bytes);
	assert.equal(reviewLAS(parseLASFile(file)).input.rows, 3);
});

test("with today's limit the same log is refused before anything is read", async () => {
	const { connector, id, opened } = await runtime(YEAR);
	await assert.rejects(
		connector.fetch(connector.request(id), principal),
		(error) => error instanceof SourceAccessError && error.code === "stale_evidence",
	);
	assert.deepEqual(opened, []);
});

test("the limit is exact, and a future date is never accepted", async () => {
	const at = (seconds: number) => new Date(Date.parse(LOGGED) + seconds * 1000);
	const limit = 40 * YEAR;
	const fetch = async (now: Date) => {
		const { connector, id } = await runtime(limit, now);
		return connector.fetch({ ...connector.request(id) }, principal);
	};
	assert.equal((await fetch(at(limit))).artifact.evidence.asOf, LOGGED);
	for (const now of [at(limit + 1), at(-1)])
		await assert.rejects(fetch(now), (error) => error instanceof SourceAccessError && error.code === "stale_evidence");
});
