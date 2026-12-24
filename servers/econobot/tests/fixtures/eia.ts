/** Answers in the layout of the EIA API, version 2, from a site on loopback. The prices are synthetic. */
import fs from "node:fs/promises";
import path from "node:path";
import type { TestContext } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";

export const row = (period: string, value: unknown, series = "RWTC", units = "$/BBL") => ({
	period,
	duoarea: "YCUOK",
	"product-name": "WTI Crude Oil",
	series,
	value,
	units,
});
/** `total` is text in the real answers, and the request is repeated without the key. */
export const answer = (rows: object[], { frequency = "monthly", total = String(rows.length) } = {}) =>
	JSON.stringify({
		response: { total, frequency, data: rows },
		request: { params: { frequency } },
		apiVersion: "2.1.14",
	});
export const selection = {
	kind: "eia-prices" as const,
	series: ["RWTC"],
	frequency: "monthly" as "daily" | "monthly" | "annual",
	reportedUnit: "$/BBL",
	currency: "USD",
	unit: "bbl",
	maxObservationAgeDays: 90,
};
export const KEY = "synthetic-eia-key-0001";

export async function eiaSite(t: TestContext, answers: string[]) {
	const query = (index: number) =>
		`data/?frequency=monthly&data[0]=value&facets[series][]=RWTC&sort[0][column]=period&length=5000&offset=${index}`;
	const files = Object.fromEntries(answers.map((text, index) => [query(index), text]));
	const site = await openPublisher(files, { folder: "/v2/petroleum/pri/spt/", keyHeader: "X-Api-Key" });
	t.after(site.close);
	const { root } = site;
	const scope = {
		customerId: "operator-fixture",
		assetId: "asset-fixture",
		taskId: "task.economist",
		employeeId: "employee.economist",
	};
	const connectorConfiguration = publisherConfiguration(site, {
		scope,
		format: "json",
		unit: { field: "response.data.value", unit: "$/BBL" },
		expiresAt: "2026-10-20T00:00:00Z",
		asOf: answers.map(() => "2026-10-10T00:00:00Z"),
	});
	const credentialRef = `file:${path.join(root, "eia-key")}`;
	connectorConfiguration.transport.settings.apiKeyHeader = "X-Api-Key";
	connectorConfiguration.auth = { ref: { id: "static-key", version: "0.1.0" }, credentialRef, settings: {} };
	await fs.writeFile(path.join(root, "eia-key"), KEY, { mode: 0o600 });
	const config = {
		version: "0.1.0",
		qualification: "fixture",
		directory: path.join(root, "state"),
		auditFile: path.join(root, "state", "import.jsonl"),
		correlation: { runId: "import.fixture", traceId: "a".repeat(32) },
		localOperator: { uid: process.getuid!(), subjectId: "operator" },
		sensitiveFiles: [path.join(root, "eia-key")],
		outputId: "evidence.market-prices",
		outputFile: path.join(root, "market-prices.csv"),
		selection: structuredClone(selection),
		connectorConfiguration,
	};
	const file = path.join(root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write, clock: () => new Date("2026-10-19T12:00:00Z") };
}
