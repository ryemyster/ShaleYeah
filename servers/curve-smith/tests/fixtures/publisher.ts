/** A regulator's download site on loopback. Its certificate is made for one test and deleted with it. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";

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
	const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "curve-smith-import-")));
	const subject = ["-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"];
	const certificate = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", ...subject];
	execFileSync("openssl", [...certificate, "-keyout", "key.pem", "-out", "cert.pem"], { cwd: root, stdio: "pipe" });
	const [key, cert] = await Promise.all(["key.pem", "cert.pem"].map((name) => fs.readFile(path.join(root, name))));
	const requests: string[] = [];
	const server = https.createServer({ key, cert }, (request, response) => {
		requests.push(request.url ?? "");
		const body = files[path.basename(request.url ?? "")];
		response.writeHead(body === undefined ? 404 : 200, { "content-type": "text/csv" }).end(body);
	});
	await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
	t.after(async () => {
		server.closeAllConnections();
		server.close();
		await fs.rm(root, { recursive: true, force: true });
	});
	const origin = `https://localhost:${(server.address() as AddressInfo).port}/production/`;
	const layout = new URL("../../examples/layouts/us-co-ecmc-monthly.json", import.meta.url);
	const scope = {
		customerId: "operator",
		assetId: "asset",
		taskId: "task.reservoir",
		employeeId: "reservoir-engineer",
	};
	const usagePolicy = { id: "policy.public-data", version: "r1" };
	const caFile = path.join(root, "cert.pem");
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
		connectorConfiguration: {
			contractVersion: "0.2.0",
			manifest: {
				contractVersion: "0.2.0",
				kind: "data-connector-manifest",
				id: "connector.publisher",
				revision: "r1",
				owner: { customerId: scope.customerId, employeeId: scope.employeeId },
				sourceKinds: ["public-download"],
				formats: ["delimited"],
				allowedOperations: ["fetch"],
				requiredScopes: ["source:read"],
				limits: { maxBytes: 1_000_000, maxAgeSeconds: 31_536_000, timeoutMs: 10_000 },
			},
			transport: {
				ref: { id: "https", version: "0.1.0" },
				settings: { allowedLocations: [origin], network: "loopback", caFile },
			},
			auth: null,
			scope,
			taskRevision: "r1",
			grant: {
				subjectId: "operator",
				scope,
				taskRevision: "r1",
				connectorId: "connector.publisher",
				sourceIds: Object.keys(files).map((name) => `source.${name}`),
				operations: ["fetch"],
				requiredScopes: ["source:read"],
				usagePolicy,
				expiresAt: "2026-01-02T00:00:00Z",
				revoked: false,
			},
			sources: Object.entries(files).map(([name, content], index) => ({
				sourceKind: "public-download",
				format: "delimited",
				locator: origin + name,
				jurisdiction: "US-CO",
				units: [{ field: "OilProduced", unit: "bbl", origin: "operator-declared" }],
				accessNotes: "Public download",
				licenseNotes: "Synthetic fixture in the publisher's layout",
				evidence: {
					id: `source.${name}`,
					uri: origin + name,
					hash: { algorithm: "sha256", value: createHash("sha256").update(content).digest("hex") },
					revision: "r1",
					asOf: `2025-0${index + 1}-15T00:00:00Z`,
					accessClassification: "public",
					usagePolicy,
				},
			})),
		},
	};
	const file = path.join(root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { config, file, files, requests, root, write, clock: () => new Date("2025-06-01T00:00:00Z") };
}
