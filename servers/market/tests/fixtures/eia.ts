/** Three answers in the layout of the EIA API, version 2, from a site on loopback. The values are synthetic. */
import fs from "node:fs/promises";
import path from "node:path";
import type { TestContext } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { scope } from "./employee.js";

export const KEY = "synthetic-eia-key-0001";
export const answer = (series: string, units: string, values: Record<string, string | null>) => {
	const data = Object.entries(values).map(([period, value]) => ({ period, series, units, value, product: "EPC0" }));
	return JSON.stringify({
		response: { total: String(data.length), frequency: "monthly", data },
		apiVersion: "2.1.14",
	});
};
const kept = (id: string, eiaSeries: string, reportedUnit: string, basis: string, location: string) => ({
	id,
	eiaSeries,
	reportedUnit,
	basis,
	commodity: reportedUnit === "$/BBL" ? "oil" : "gas",
	location,
});

export async function eiaSite(t: TestContext) {
	const files = {
		"petroleum/pri/spt/data/?frequency=monthly&facets[series][]=RWTC": answer("RWTC", "$/BBL", {
			"2026-09": "97.31",
			"2026-08": "83.9",
		}),
		"petroleum/pri/dfp1/data/?frequency=monthly&facets[series][]=F004008__3": answer("F004008__3", "$/BBL", {
			"2026-08": "81.15",
			"2026-09": "95.61",
		}),
		"natural-gas/cons/heat/data/?frequency=monthly&facets[series][]=NGA_EPG0_VGTH_SCO_BTUCF": answer(
			"NGA_EPG0_VGTH_SCO_BTUCF",
			"BTU/CF",
			{ "2026-09": "1087" },
		),
	};
	const site = await openPublisher(files, { folder: "/v2/", keyHeader: "X-Api-Key" });
	t.after(site.close);
	const { root } = site;
	const connectorConfiguration = publisherConfiguration(site, {
		scope,
		format: "json",
		unit: { field: "response.data.value", unit: "$/BBL" },
		expiresAt: "2026-12-20T00:00:00Z",
		asOf: Object.keys(files).map(() => "2026-11-10T00:00:00Z"),
	});
	connectorConfiguration.sources[2].units[0].unit = "BTU/CF";
	const keyFile = path.join(root, "eia-key");
	connectorConfiguration.transport.settings.apiKeyHeader = "X-Api-Key";
	connectorConfiguration.auth = {
		ref: { id: "static-key", version: "0.1.0" },
		credentialRef: `file:${keyFile}`,
		settings: {},
	};
	await fs.writeFile(keyFile, KEY, { mode: 0o600 });
	const monthly = { frequency: "monthly", maxObservationAgeDays: 90 };
	const config = {
		version: "0.1.0",
		qualification: "fixture",
		directory: path.join(root, "state"),
		auditFile: path.join(root, "state", "import.jsonl"),
		correlation: { runId: "import.fixture", traceId: "a".repeat(32) },
		localOperator: { uid: process.getuid!(), subjectId: "operator" },
		sensitiveFiles: [keyFile],
		outputId: "evidence.published",
		outputFile: path.join(root, "published-series.json"),
		answers: [
			{ source: "source.1", ...monthly, series: [kept("eia.wti", "RWTC", "$/BBL", "spot-benchmark", "Cushing")] },
			{
				source: "source.2",
				...monthly,
				series: [kept("eia.colorado", "F004008__3", "$/BBL", "regional-average", "Colorado")],
			},
			{
				source: "source.3",
				...monthly,
				series: [kept("eia.heat", "NGA_EPG0_VGTH_SCO_BTUCF", "BTU/CF", "heat-content", "Colorado")],
			},
		],
		connectorConfiguration,
	};
	const file = path.join(root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, files, config, file, write, clock: () => new Date("2026-11-13T06:00:00.000Z") };
}
