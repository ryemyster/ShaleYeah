import { staticKeyAuth } from "../auth.js";
import type { SourceFormatProfile } from "../plugins.js";
import { type ConnectorOptions, createConnectorRuntime } from "../runtime.js";
import { httpsTransport } from "../transport-https.js";
import { delimitedFormat } from "./tables.js";

/** What an import needs to fetch text tables that an agency publishes, alone or in a zip archive. */
export const publicTableRuntime = (
	configuration: unknown,
	hooks: Omit<ConnectorOptions, "transports" | "authProviders" | "formats">,
	formats: readonly SourceFormatProfile[] = [delimitedFormat],
) =>
	createConnectorRuntime(configuration, {
		...hooks,
		transports: [httpsTransport],
		authProviders: [staticKeyAuth],
		formats,
	});
