/** Starts a server on this computer's own address for one enrolled employee. Every server's
 * `examples/local-http.mjs` is this function and the server's own names. */
import { z } from "zod";
import { loadJsonlEmitter } from "./events.js";
import { bindMCPEvents } from "./mcp-events.js";
import type { MCPPrincipal } from "./mcp-http-access.js";
import type { MCPServerConfig } from "./mcp-server.js";
import { createFileModelCredentialResolver } from "./model-provider.js";
import { readPrivateJson } from "./private-json.js";

const file = z.string().min(1).max(4096);
const settings = z.object({
	accessTokenFile: file,
	eventConfigFile: file,
	dataPath: file,
	requireCorrelation: z.boolean().default(false),
});
const guarded = z.object({ sensitiveFiles: z.array(file) });

/** What the server's own private configuration gives: who may call, and how to close its stores. */
interface LocalHttpBinding {
	localPrincipal: MCPPrincipal;
	close: () => void;
}
export type LocalHttpOptions<Binding extends object = object> = Binding &
	Required<Pick<MCPServerConfig, "http" | "dataPath">> &
	Pick<MCPServerConfig, "events">;

export interface LocalHttpRole<Binding extends LocalHttpBinding> {
	/** The server's name for people. */
	name: string;
	/** Start of its environment variables: `GEOWIZ` for `GEOWIZ_HTTP_CONFIG_FILE`. */
	settings: string;
	/** The entry of the launcher's settings that names the server's own private file. */
	configFile: string;
	/** ID of the access policy, such as `access.geologist`. */
	access: string;
	/** The scope that a caller needs to connect at all. */
	connectionScope: string;
	/** Every tool, listed under the scope that it needs. A tool that is not listed cannot be called. */
	toolScopes: Readonly<Record<string, readonly string[]>>;
	/** Every call has to carry the event data of the task's run. With `configured`, only if the launcher's settings
	 * say `requireCorrelation`, for a server that also serves clients which know nothing about it. */
	correlation?: "configured";
	/** Open the server's own private file. */
	load: (file: string) => Promise<Binding>;
	create: (options: LocalHttpOptions<Binding>) => { initialize: () => Promise<unknown>; stop: () => Promise<unknown> };
}

function access<Binding extends LocalHttpBinding>(
	role: LocalHttpRole<Binding>,
	principal: MCPPrincipal,
	accessToken: string,
	emitter: Awaited<ReturnType<typeof loadJsonlEmitter>>,
): MCPServerConfig["http"] {
	const scoped = Object.entries(role.toolScopes).flatMap(([scope, tools]) => tools.map((tool) => [tool, [scope]]));
	return {
		access: {
			mode: "local",
			principal,
			accessToken,
			bindHost: "127.0.0.1",
			allowedHosts: ["127.0.0.1"],
			allowedOrigins: [],
			policy: {
				id: role.access,
				version: "r1",
				connectionScopes: [role.connectionScope],
				toolScopes: Object.fromEntries(scoped),
				resourceScopes: {},
			},
			audit: async ({ decision }) => {
				const allowed = decision === "allow";
				await emitter.emit("tool", allowed ? "succeeded" : "blocked", allowed ? {} : { errorCode: "access_denied" });
			},
		},
	};
}

/** Start the server, or say that it did not start and set the exit code. The message holds no value or path. */
export async function serveLocalHttp<Binding extends LocalHttpBinding>(
	role: LocalHttpRole<Binding>,
	env: NodeJS.ProcessEnv = process.env,
	report: (message: string) => void = console.error,
) {
	let binding: Binding | undefined;
	try {
		const given = await readPrivateJson(env[`${role.settings}_HTTP_CONFIG_FILE`] ?? "");
		const config = settings.parse(given);
		const configFile = z.object({ [role.configFile]: file }).parse(given)[role.configFile];
		// The server looks for the content of these files in everything that it reads or returns.
		const { sensitiveFiles } = guarded.parse(await readPrivateJson(configFile, 8_000_000));
		if (!sensitiveFiles.includes(config.accessTokenFile))
			throw new Error("The access token has to be a sensitive file");
		binding = await role.load(configFile);
		const { localPrincipal } = binding;
		const owner = { customerId: localPrincipal.customerId, employeeId: localPrincipal.employeeId };
		const resolve = createFileModelCredentialResolver(owner);
		const accessToken = await resolve(owner, `file:${config.accessTokenFile}`, "agent");
		const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
		const correlated = role.correlation !== "configured" || config.requireCorrelation;
		const server = role.create({
			...binding,
			events: correlated ? bindMCPEvents(emitter) : undefined,
			dataPath: config.dataPath,
			http: access(role, localPrincipal, accessToken, emitter),
		} as LocalHttpOptions<Binding>);
		await server.initialize();
		const opened = binding;
		const close = async () => {
			await server.stop();
			opened.close();
		};
		process.once("SIGINT", close);
		process.once("SIGTERM", close);
		return { close };
	} catch {
		report(`${role.name} HTTP startup blocked: private access, source, event and review configuration required.`);
		binding?.close();
		process.exitCode = 1;
	}
}
