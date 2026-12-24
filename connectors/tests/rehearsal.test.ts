import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { test } from "node:test";
import { createConnectorRuntime, csvFormat, httpsTransport, SourceAccessError } from "../src/index.js";
import { openPublisher, publisherConfiguration } from "../src/rehearsal.js";

const scope = { customerId: "operator", assetId: "asset", taskId: "task", employeeId: "employee" };
const who = { subjectId: "operator", customerId: "operator", employeeId: "employee", scopes: ["source:read"] };

test("the rehearsal site is read over real HTTPS, and is gone afterwards", async () => {
	const site = await openPublisher({ "prices.csv?year=2025": "day,price\n1,70\n" }, { keyHeader: "X-Key" });
	try {
		const configuration = publisherConfiguration(site, {
			scope,
			format: "csv",
			unit: { field: "price", unit: "USD/bbl" },
			expiresAt: "2026-01-02T00:00:00Z",
			asOf: ["2025-06-01T00:00:00Z"],
		});
		const runtime = createConnectorRuntime(configuration, {
			transports: [httpsTransport],
			authProviders: [],
			formats: [csvFormat],
			currentGrant: async () => configuration.grant,
			audit: async () => {},
			clock: () => new Date("2025-06-02T00:00:00Z"),
		});
		const { bytes, artifact } = await runtime.fetch(runtime.request("source.1"), who);
		assert.equal(Buffer.from(bytes).toString(), "day,price\n1,70\n");
		assert.equal(artifact.evidence.uri, `${site.origin}prices.csv`, "a query is never published");
		assert.deepEqual([site.requests, site.keys], [["/data/prices.csv?year=2025"], [undefined]]);
		site.files["prices.csv?year=2025"] = "day,price\n1,71\n";
		await assert.rejects(runtime.fetch(runtime.request("source.1"), who), SourceAccessError);
	} finally {
		await site.close();
	}
	await assert.rejects(fs.stat(site.root));
});
