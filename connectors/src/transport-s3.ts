import { cancelled, reject } from "./errors.js";
import { createHttpsClient, httpsSettings, sourceBytes } from "./https-client.js";
import { allowedLocations, filePath, parseLocation, permittedLocations } from "./network.js";
import type { OpenTransport, PluginSettings, SourceTransport } from "./plugins.js";
import { signGet, strictEncode } from "./s3-signature.js";
import { matching, oneOf, printable, readSettings, revisionOrigin } from "./settings.js";

type Addressing = "path" | "virtual-host";
const BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

export function objectUrl(endpoint: URL, addressing: Addressing, bucket: string, key: string): URL {
	const url = new URL(endpoint);
	const path = key.split("/").map(strictEncode).join("/");
	if (addressing === "virtual-host") url.host = `${bucket}.${endpoint.host}`;
	url.pathname = addressing === "virtual-host" ? path : `/${bucket}${path}`;
	return url;
}

function open(settings: PluginSettings): OpenTransport {
	const chosen = readSettings(
		settings,
		{ allowedLocations, endpoint: printable, region: matching(/^[a-z0-9-]{1,64}$/), accessKeyId: printable },
		{ ...httpsSettings, addressing: oneOf("path", "virtual-host"), revision: revisionOrigin },
	);
	const { folders, locate } = permittedLocations(chosen.allowedLocations, "s3:");
	if (!folders.every(({ host }) => BUCKET.test(host))) reject("access_denied");
	const endpoint = parseLocation(`${chosen.endpoint}/`, "https:");
	if (endpoint.pathname !== "/" || endpoint.search) reject("access_denied");
	const send = createHttpsClient(chosen);
	return {
		async fetch(source, { maxBytes, credential, signal }) {
			const { url: location } = locate(source.locator);
			const url = objectUrl(endpoint, chosen.addressing ?? "path", location.host, filePath(location));
			// An open bucket needs no key, so read it with the HTTPS transport instead.
			if (credential?.kind !== "secret") return reject("access_denied");
			cancelled(signal);
			const { region, accessKeyId } = chosen;
			const headers = signGet({ url, headers: {}, region, accessKeyId, secret: credential.value, now: new Date() });
			const reply = await send({ url, headers, maxBytes, signal });
			// S3 answers 403 for a wrong or rotated key as well as for a forbidden object.
			return sourceBytes(reply, source, { refused: [401, 403], revision: chosen.revision });
		},
	};
}

/** Reads objects from Amazon S3 or a compatible store. A locator is `s3://bucket/key`, below
 * one of `settings.allowedLocations`; the credential is the secret access key. */
export const s3Transport: SourceTransport = {
	id: "s3",
	version: "0.1.0",
	sourceKinds: ["operator-file", "licensed-export", "public-download"],
	open,
};
