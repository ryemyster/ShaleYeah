/** Colorado's yearly files on a loopback site. The volumes are synthetic. */
import fs from "node:fs/promises";
import path from "node:path";
import type { TestContext } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";

const HEADER = "ReportMonth,ReportYear,DaysProduced,AcceptedDate,ApiCountyCode,ApiSequenceNumber,ApiSidetrack,";
/** Rows as Colorado publishes them: `month,year,days,accepted`, a well, and its oil and gas. */
export const table = (...rows: string[]) =>
	`${HEADER}FormationCode,OilProduced,GasProduced\n${rows.map((row) => `${row}\n`).join("")}`;
export const row = (
	month: number,
	year: number,
	days: number,
	oil: number | "",
	accepted = "2025-01-14 00:00:00.000",
) => `${month},${year},${days},${accepted},001,05242,00,"DSND  ",${oil},NULL`;

export async function publisher(t: TestContext, files: Record<string, string>) {
	const site = await openPublisher(files, { folder: "/production/" });
	t.after(site.close);
	const { root } = site;
	const layout = new URL("../../examples/layouts/us-co-ecmc-monthly.json", import.meta.url);
	const config = {
		version: "0.1.0",
		qualification: "fixture",
		directory: path.join(root, "state"),
		auditFile: path.join(root, "state", "import.jsonl"),
		correlation: { runId: "import.fixture", traceId: "a".repeat(32) },
		localOperator: { uid: process.getuid!(), subjectId: "operator" },
		sensitiveFiles: [] as string[],
		historyId: "evidence.history",
		historyFile: path.join(root, "history.json"),
		evidenceKind: "synthetic",
		formation: "Fixture sandstone",
		product: "oil",
		timeBasis: { unit: "day", daysPerUnit: 1 },
		layout: JSON.parse(await fs.readFile(layout, "utf8")),
		wells: [
			{
				wellRef: { id: "well.05-001-05242", revision: "00-DSND" },
				key: { ApiCountyCode: "001", ApiSequenceNumber: "05242", ApiSidetrack: "00", FormationCode: "DSND" },
			},
		],
		connectorConfiguration: publisherConfiguration(site, {
			scope: {
				customerId: "operator",
				assetId: "asset",
				taskId: "task.reservoir",
				employeeId: "reservoir-engineer",
			},
			format: "delimited",
			unit: { field: "OilProduced", unit: "bbl" },
			expiresAt: "2026-01-02T00:00:00Z",
			asOf: Object.keys(files).map((_, index) => `2025-0${index + 1}-15T00:00:00Z`),
		}),
	};
	const file = path.join(root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write, clock: () => new Date("2025-06-01T00:00:00Z") };
}
