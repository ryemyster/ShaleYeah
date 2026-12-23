/** One careful HTTPS request, shared by the HTTPS and object-storage transports and the
 * OAuth2 sign-in. It never follows a redirect, because that would leave the allowlist. */
import { readFileSync } from "node:fs";
import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import https from "node:https";
import { setTimeout as sleep } from "node:timers/promises";
import type { Network } from "@shaleyeah/contracts/network";
import { reject, SourceAccessError, SourceAuthenticationError } from "./errors.js";
import { connectHost, guardedLookup, network } from "./network.js";
import type { SourceBytes, SourceDescriptor } from "./plugins.js";
import { absolutePath, within } from "./settings.js";

/** Optional settings for any plug-in that uses this client. */
export const httpsSettings = { network, caFile: absolutePath, requestsPerSecond: within(0.01, 50) };

export interface HttpsRequest {
	url: URL;
	headers?: Record<string, string>;
	/** With a body, the request is a POST. */
	body?: string;
	clientCertificate?: { cert: string; key: string };
	maxBytes: number;
	signal: AbortSignal;
}
export interface HttpsReply {
	status: number;
	headers: IncomingHttpHeaders;
	/** Empty unless the status is 200: error pages are neither data nor safe to report. */
	bytes: Buffer;
}
export type HttpsClient = (request: HttpsRequest) => Promise<HttpsReply>;

const BUSY = [429, 502, 503, 504];
const MAX_ATTEMPTS = 3;
const FIRST_WAIT_MS = 250;
const LONGEST_WAIT_MS = 30_000;

async function readBody(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
	const { "content-length": declared, "content-encoding": encoding = "identity" } = response.headers;
	// The hash covers the source's own bytes, so a compressed copy is not the same evidence.
	if (encoding !== "identity" || Number(declared ?? 0) > maxBytes) reject("source_unavailable");
	const chunks: Buffer[] = [];
	let length = 0;
	for await (const chunk of response) {
		length += chunk.length;
		if (length > maxBytes) reject("source_unavailable");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/** How long the server asked us to wait, as seconds or as a date. */
function requestedWait(header: string | undefined): number {
	if (!header) return 0;
	const seconds = Number(header);
	return Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now() || 0;
}

function readCertificate(file: string): string {
	try {
		return readFileSync(file, "utf8");
	} catch {
		return reject("access_denied");
	}
}

export function createHttpsClient(settings: {
	network?: Network;
	caFile?: string;
	requestsPerSecond?: number;
}): HttpsClient {
	const allowed = settings.network ?? "public";
	const interval = 1000 / (settings.requestsPerSecond ?? 5);
	const trust = {
		// With its own authority configured, a source is not trusted through any public one.
		ca: settings.caFile && readCertificate(settings.caFile),
		lookup: guardedLookup(allowed),
		minVersion: "TLSv1.2",
		// Stated because an environment variable can otherwise switch verification off.
		rejectUnauthorized: true,
		agent: false,
	} as const;
	let nextStart = 0;

	async function takeTurn(signal: AbortSignal): Promise<void> {
		const now = performance.now();
		const start = Math.max(now, nextStart);
		nextStart = start + interval;
		if (start > now) await sleep(start - now, undefined, { signal });
	}

	async function send(request: HttpsRequest): Promise<HttpsReply> {
		const { url, headers, body, clientCertificate, maxBytes, signal } = request;
		connectHost(url, allowed);
		const response = await new Promise<IncomingMessage>((resolve, fail) => {
			const method = body === undefined ? "GET" : "POST";
			const options = { ...trust, ...clientCertificate, method, headers, signal };
			https.request(url, options, resolve).on("error", fail).end(body);
		});
		try {
			const status = response.statusCode ?? 0;
			const bytes = status === 200 ? await readBody(response, maxBytes) : Buffer.alloc(0);
			return { status, headers: response.headers, bytes };
		} finally {
			response.destroy();
		}
	}

	return async (request) => {
		try {
			for (let attempt = 1; ; attempt++) {
				await takeTurn(request.signal);
				const reply = await send(request);
				if (!BUSY.includes(reply.status) || attempt === MAX_ATTEMPTS) return reply;
				const wait = Math.max(FIRST_WAIT_MS * 2 ** (attempt - 1), requestedWait(reply.headers["retry-after"]));
				if (wait > LONGEST_WAIT_MS) return reply;
				await sleep(wait, undefined, { signal: request.signal });
			}
		} catch (error) {
			// Network and TLS errors name hosts and certificates, so only a code leaves.
			throw error instanceof SourceAccessError ? error : new SourceAccessError("source_unavailable");
		}
	};
}

/** Turn a reply into source bytes. `refused` lists the statuses that mean "sign in again". */
export function sourceBytes(
	reply: HttpsReply,
	source: SourceDescriptor,
	options: { refused: number[]; revision: SourceBytes["revisionOrigin"] | undefined },
): SourceBytes {
	if (options.refused.includes(reply.status)) throw new SourceAuthenticationError();
	if (reply.status === 403) reject("access_denied");
	if (reply.status !== 200) reject("source_unavailable");
	const { revision, asOf } = source.evidence;
	// The as-of date is always the operator's: a server's date says when a file was saved,
	// not how old the measurements in it are.
	if (options.revision !== "source-reported")
		return { bytes: reply.bytes, revision, asOf, revisionOrigin: "operator-declared" };
	const version = reply.headers["x-amz-version-id"]?.toString();
	const reported = version && version !== "null" ? version : reply.headers.etag?.replace(/^(?:W\/)?"|"$/g, "");
	return {
		bytes: reply.bytes,
		revision: reported || reject("revision_mismatch"),
		asOf,
		revisionOrigin: "source-reported",
	};
}
