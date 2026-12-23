import type { Scope } from "@shaleyeah/contracts";
import { reject } from "./errors.js";
import type { PluginSettings, SourceAuthorization, SourceAuthProvider, SourceCredential } from "./plugins.js";

/** The configured reference already is the credential: an API key or password. */
export const staticKeyAuth: SourceAuthProvider = {
	id: "static-key",
	version: "0.1.0",
	async authorize({ settings, resolve }) {
		if (Object.keys(settings).length) reject("unsupported_capability");
		return { credential: { kind: "secret", value: await resolve() } };
	},
};

/** Renew early, so a credential cannot expire while a read is in progress. */
const RENEWAL_MARGIN_MS = 30_000;

function usable(credential: SourceCredential): boolean {
	const values = credential.kind === "secret" ? [credential.value] : [credential.certificate, credential.key];
	return values.every((value) => typeof value === "string" && value.length > 0 && value.length <= 65_536);
}

/**
 * Signs in for one connector. A runtime serves one employee, so credentials are kept only
 * inside it and separately for each source: they are never shared across owners or sources.
 */
export function createSignIn(options: {
	provider: SourceAuthProvider;
	settings: PluginSettings;
	resolve: (signal: AbortSignal) => Promise<string>;
	scope: Scope;
	clock: () => Date;
}) {
	const kept = new Map<string | null, SourceAuthorization>();
	return {
		async credential(sourceId: string | null, signal: AbortSignal): Promise<SourceCredential> {
			const current = kept.get(sourceId);
			const deadline = options.clock().getTime() + RENEWAL_MARGIN_MS;
			if (current?.expiresAt !== undefined && current.expiresAt > deadline) return current.credential;
			kept.delete(sourceId);
			const issued = await options.provider.authorize({
				settings: options.settings,
				resolve: () => options.resolve(signal),
				scope: structuredClone(options.scope),
				sourceId,
				signal,
			});
			if (!usable(issued.credential)) reject("access_denied");
			if (issued.expiresAt !== undefined) kept.set(sourceId, issued);
			return issued.credential;
		},
		/** The source refused this credential, so the next request must get a new one. */
		forget: (sourceId: string | null) => void kept.delete(sourceId),
	};
}
export type SignIn = ReturnType<typeof createSignIn>;
