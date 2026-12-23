import { randomBytes } from "node:crypto";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createConnectorRuntime, operatorFileTransport, type SourceFormatProfile } from "@shaleyeah/connectors";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import type { MCPHttpAccessConfig } from "@shaleyeah/sdk";
import { GeowizServer } from "../../src/index.js";

export const principal = {
	subjectId: "operator",
	customerId: "operator-demo",
	employeeId: "employee.geologist",
	scopes: ["mcp:connect", "geowiz:analyze", "source:read"],
};

/** Start a real protected Geowiz on the given sources, and connect a client to it. */
export async function connectedServer(
	t: { after: (fn: () => Promise<void>) => void },
	config: AnyConnectorConfiguration,
	formats: readonly SourceFormatProfile[],
	tools: string[],
) {
	// Counts connector audit records, so a test can prove a call never reached the source.
	const sourceEvents: unknown[] = [];
	const sources = createConnectorRuntime(config, {
		audit: async (event) => {
			sourceEvents.push(event);
		},
		transports: [operatorFileTransport],
		formats,
		currentGrant: async () => config.grant,
	});
	const token = randomBytes(32).toString("base64url");
	const access: MCPHttpAccessConfig = {
		mode: "local",
		accessToken: token,
		allowedHosts: ["127.0.0.1"],
		principal,
		policy: {
			id: "fixture",
			version: "r1",
			connectionScopes: ["mcp:connect"],
			toolScopes: Object.fromEntries(tools.map((name) => [name, ["geowiz:analyze"]])),
			resourceScopes: {},
		},
		audit: () => {},
	};
	const workspace = "transport" in config ? String(config.transport.settings.workspaceRoot) : config.workspaceRoot;
	const prior = process.env.PORT;
	process.env.PORT = "0";
	const server = new GeowizServer({ dataPath: path.join(workspace, "data"), sourceRuntime: sources, http: { access } });
	if (prior === undefined) delete process.env.PORT;
	else process.env.PORT = prior;
	const client = new Client(
		{ name: "tool-surface", version: "0.1.0" },
		{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
	);
	await server.initialize();
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.httpPort()}/mcp`), {
			requestInit: { headers: { Authorization: `Bearer ${token}` } },
		}),
	);
	t.after(async () => {
		await client.close();
		await server.stop();
	});
	return { client, sourceEvents };
}
