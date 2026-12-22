import { cancelled } from "./errors.js";
import { createHttpsClient, httpsSettings, sourceBytes } from "./https-client.js";
import { allowedLocations, permittedLocations } from "./network.js";
import type { OpenTransport, PluginSettings, SourceCredential, SourceTransport } from "./plugins.js";
import { matching, readSettings, revisionOrigin } from "./settings.js";

function signedHeaders(credential: SourceCredential | undefined, apiKeyHeader?: string): Record<string, string> {
	if (credential?.kind !== "secret") return {};
	return apiKeyHeader ? { [apiKeyHeader]: credential.value } : { authorization: `Bearer ${credential.value}` };
}

function open(settings: PluginSettings): OpenTransport {
	const chosen = readSettings(
		settings,
		{ allowedLocations },
		{ ...httpsSettings, apiKeyHeader: matching(/^[A-Za-z0-9-]{1,64}$/), revision: revisionOrigin },
	);
	const { locate } = permittedLocations(chosen.allowedLocations, "https:");
	const send = createHttpsClient(chosen);
	return {
		async fetch(source, { maxBytes, credential, signal }) {
			const { url } = locate(source.locator);
			cancelled(signal);
			const clientCertificate =
				credential?.kind === "client-certificate" ? { cert: credential.certificate, key: credential.key } : undefined;
			const headers = signedHeaders(credential, chosen.apiKeyHeader);
			const reply = await send({ url, headers, clientCertificate, maxBytes, signal });
			return sourceBytes(reply, source, { refused: [401], revision: chosen.revision });
		},
	};
}

/** Downloads permitted files over HTTPS. A locator is the full URL, below one of
 * `settings.allowedLocations`. */
export const httpsTransport: SourceTransport = {
	id: "https",
	version: "0.1.0",
	sourceKinds: ["public-download", "internal-api", "licensed-export"],
	open,
};
