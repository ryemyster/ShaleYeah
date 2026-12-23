import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { staticKeyAuth } from "./auth.js";
import { reject } from "./errors.js";
import type { PluginSettings, SourceAuthProvider, SourceFormatProfile, SourceTransport } from "./plugins.js";

interface Installed {
	transports: readonly SourceTransport[];
	authProviders?: readonly SourceAuthProvider[];
	formats: readonly SourceFormatProfile[];
}
interface Selection {
	transport: { ref: { id: string; version: string }; settings: PluginSettings };
	auth: { ref: { id: string; version: string }; credentialRef: string; settings: PluginSettings } | null;
}

/** Configuration 0.1.0 names one adapter, a workspace and an optional key; that is a file
 * transport with the static-key sign-in, so existing files keep working. */
function selection(config: AnyConnectorConfiguration): Selection {
	if (config.contractVersion === "0.2.0") return { transport: config.transport, auth: config.auth };
	const { id, version } = staticKeyAuth;
	return {
		transport: { ref: config.adapterRef, settings: { workspaceRoot: config.workspaceRoot } },
		auth: config.credentialRef ? { ref: { id, version }, credentialRef: config.credentialRef, settings: {} } : null,
	};
}

function installed<T extends { id: string; version: string }>(
	items: readonly T[],
	ref: { id: string; version: string },
): T {
	return items.find((item) => item.id === ref.id && item.version === ref.version) ?? reject("unsupported_capability");
}

/** Match a configuration to installed plug-ins, or stop before any access is possible. */
export function selectPlugins(config: AnyConnectorConfiguration, options: Installed) {
	const chosen = selection(config);
	const transport = installed(options.transports, chosen.transport.ref);
	const formats = new Map(options.formats.map((profile) => [profile.format as string, profile]));
	const supported = config.sources.every(
		(source) => transport.sourceKinds.includes(source.sourceKind) && formats.has(source.format),
	);
	if (!supported) reject("unsupported_capability");
	// The 0.1.0 key sign-in is built in; a 0.2.0 file must select an installed provider.
	const providers = config.contractVersion === "0.1.0" ? [staticKeyAuth] : (options.authProviders ?? []);
	return {
		transport: transport.open(structuredClone(chosen.transport.settings)),
		adapterRef: { id: transport.id, version: transport.version },
		formats,
		auth: chosen.auth && {
			provider: installed(providers, chosen.auth.ref),
			credentialRef: chosen.auth.credentialRef,
			settings: structuredClone(chosen.auth.settings),
		},
	};
}
