import { reject } from "./errors.js";
import { createHttpsClient, httpsSettings } from "./https-client.js";
import { parseLocation } from "./network.js";
import type { SourceAuthorization, SourceAuthProvider } from "./plugins.js";
import { oneOf, printable, readSettings } from "./settings.js";

const MAX_ANSWER_BYTES = 65_536;

/** Encode one value the way an HTML form does, as RFC 6749 section 2.3.1 requires. */
const formEncode = (value: string) => new URLSearchParams({ value }).toString().slice("value=".length);

/** Accept only a bearer token that is safe to put in a header. */
function readToken(bytes: Buffer): SourceAuthorization {
	let answer: Record<string, unknown> | null = null;
	try {
		answer = JSON.parse(bytes.toString("utf8"));
	} catch {
		// Handled below, without repeating any of the answer.
	}
	const { access_token: value, token_type: type, expires_in: seconds } = answer ?? {};
	const valid =
		typeof value === "string" &&
		/^[\x21-\x7e]+$/.test(value) &&
		typeof type === "string" &&
		type.toLowerCase() === "bearer" &&
		(seconds === undefined || (typeof seconds === "number" && seconds > 0));
	if (!valid) return reject("source_unavailable");
	const credential = { kind: "secret", value } as const;
	return seconds === undefined ? { credential } : { credential, expiresAt: Date.now() + seconds * 1000 };
}

/** Exchanges a client ID and secret for a short-lived token (OAuth2 client credentials).
 * The configured credential reference holds the secret; the client ID is not one. */
export const oauth2ClientCredentials: SourceAuthProvider = {
	id: "oauth2-client-credentials",
	version: "0.1.0",
	async authorize({ settings, resolve, signal }) {
		const chosen = readSettings(
			settings,
			{ tokenUrl: printable, clientId: printable },
			{ ...httpsSettings, scope: printable, audience: printable, clientAuthentication: oneOf("basic", "body") },
		);
		const url = parseLocation(chosen.tokenUrl, "https:");
		const send = createHttpsClient(chosen);
		const { clientId, scope, audience } = chosen;
		const secret = await resolve();
		const form = new URLSearchParams({ grant_type: "client_credentials" });
		if (scope) form.set("scope", scope);
		if (audience) form.set("audience", audience);
		const headers: Record<string, string> = {
			accept: "application/json",
			"content-type": "application/x-www-form-urlencoded",
		};
		if (chosen.clientAuthentication === "body") {
			form.set("client_id", clientId);
			form.set("client_secret", secret);
		} else {
			const pair = `${formEncode(clientId)}:${formEncode(secret)}`;
			headers.authorization = `Basic ${Buffer.from(pair).toString("base64")}`;
		}
		const reply = await send({ url, headers, body: form.toString(), maxBytes: MAX_ANSWER_BYTES, signal });
		return reply.status === 200 ? readToken(reply.bytes) : reject("source_unavailable");
	},
};
