/**
 * A publisher's website on loopback, for the tests of a server that imports published files. Its
 * certificate is made for one test and deleted with it. Needs `openssl`, and no network or key.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

/** Files by their path below the site's folder, with the query if there is one. Change them at any time. */
export type PublishedFiles = Record<string, string>;

export async function openPublisher(files: PublishedFiles, options: { folder?: string; keyHeader?: string } = {}) {
	const folder = options.folder ?? "/data/";
	const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "rehearsal-publisher-")));
	const subject = ["-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"];
	const certificate = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", ...subject];
	execFileSync("openssl", [...certificate, "-keyout", "key.pem", "-out", "cert.pem"], { cwd: root, stdio: "pipe" });
	const [key, cert] = await Promise.all(["key.pem", "cert.pem"].map((name) => fs.readFile(path.join(root, name))));
	const requests: string[] = [];
	/** What each request sent in `keyHeader`. */
	const keys: (string | undefined)[] = [];
	const server = https.createServer({ key, cert }, ({ url = "", headers }, response) => {
		requests.push(url);
		if (options.keyHeader) keys.push(headers[options.keyHeader.toLowerCase()]?.toString());
		const body = url.startsWith(folder) ? files[url.slice(folder.length)] : undefined;
		response.writeHead(body === undefined ? 404 : 200).end(body);
	});
	await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
	return {
		root,
		files,
		requests,
		keys,
		origin: `https://localhost:${(server.address() as AddressInfo).port}${folder}`,
		caFile: path.join(root, "cert.pem"),
		async close(): Promise<void> {
			server.closeAllConnections();
			server.close();
			await fs.rm(root, { recursive: true, force: true });
		},
	};
}

/** A connector configuration that may read every file of the site, as an operator would write it. */
export function publisherConfiguration(
	site: Pick<Awaited<ReturnType<typeof openPublisher>>, "origin" | "caFile" | "files">,
	role: {
		scope: { customerId: string; assetId: string; taskId: string; employeeId: string };
		format: string;
		unit: { field: string; unit: string };
		expiresAt: string;
		/** The as-of date of each file, in order. */
		asOf: string[];
	},
) {
	const { scope } = role;
	const usagePolicy = { id: "policy.public-data", version: "r1" };
	const connectorId = "connector.publisher";
	const settings: Record<string, unknown> = {
		allowedLocations: [site.origin],
		network: "loopback",
		caFile: site.caFile,
	};
	return {
		contractVersion: "0.2.0",
		manifest: {
			contractVersion: "0.2.0",
			kind: "data-connector-manifest",
			id: connectorId,
			revision: "r1",
			owner: { customerId: scope.customerId, employeeId: scope.employeeId },
			sourceKinds: ["public-download"],
			formats: [role.format],
			allowedOperations: ["fetch"],
			requiredScopes: ["source:read"],
			limits: { maxBytes: 1_000_000, maxAgeSeconds: 31_536_000, timeoutMs: 10_000 },
		},
		transport: { ref: { id: "https", version: "0.1.0" }, settings },
		auth: null as null | object,
		scope,
		taskRevision: "r1",
		grant: {
			subjectId: "operator",
			scope,
			taskRevision: "r1",
			connectorId,
			sourceIds: role.asOf.map((_, index) => `source.${index + 1}`),
			operations: ["fetch"],
			requiredScopes: ["source:read"],
			usagePolicy,
			expiresAt: role.expiresAt,
			revoked: false,
		},
		sources: Object.entries(site.files).map(([name, content], index) => ({
			sourceKind: "public-download",
			format: role.format,
			locator: site.origin + name,
			jurisdiction: "US",
			units: [{ ...role.unit, origin: "operator-declared" }],
			accessNotes: "Public download",
			licenseNotes: "Synthetic fixture in the publisher's layout",
			evidence: {
				id: `source.${index + 1}`,
				// Evidence never publishes a query, because one could hold a key.
				uri: site.origin + name.split("?")[0],
				hash: { algorithm: "sha256", value: createHash("sha256").update(content).digest("hex") },
				revision: "r1",
				asOf: role.asOf[index],
				accessClassification: "public",
				usagePolicy,
			},
		})),
	};
}
