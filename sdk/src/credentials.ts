/**
 * Owner-scoped credential references, resolved through one interface (#815).
 *
 * Configuration never holds a credential value, only a reference that is resolved at
 * the moment of use. The grammar and rules match the Python employee runtime
 * (`shaleyeah_employee.credentials`); both are tested against
 * contracts/fixtures/credential-parity.json.
 *
 *   file:/abs/path                                      private local file (development)
 *   secret:vault/<customer>/<employee>/<name>[#field]   HashiCorp Vault KV v2
 *   secret:keychain/<customer>/<employee>/<name>        OS keychain (local development)
 *   identity:gcp/<customer>/<employee>                  keyless Google workload identity
 *
 * The customer and employee in a reference must be the caller's own. Values are read
 * again after a short TTL, so rotation needs no restart and revocation takes effect
 * within the TTL. Failures fail closed, with no environment fallback. Every use, cached or
 * fetched, is audited with a fingerprint (a short hash) so usage can be counted per key
 * version; never the value or the reference.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { readPrivateText } from "./private-json.js";

export const CREDENTIAL_PURPOSES = ["agent", "synthesis", "judge", "source", "tool", "mcp"] as const;
export type CredentialPurpose = (typeof CREDENTIAL_PURPOSES)[number];
export type CredentialErrorCode =
	| "invalid_reference"
	| "invalid_configuration"
	| "credential_denied"
	| "credential_unavailable";
export interface CredentialOwner {
	customerId: string;
	employeeId: string;
}

/** A safe failure: the message is only the code, never a reference or a value. */
export class CredentialError extends Error {
	constructor(readonly code: CredentialErrorCode) {
		super(code);
		this.name = "CredentialError";
	}
}

export interface CredentialReference {
	scheme: "file" | "secret" | "identity";
	backend: "file" | "vault" | "keychain" | "gcp";
	path: string;
	field: string | null;
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SECRET_BACKENDS = new Set(["vault", "keychain"]);
const IDENTITY_PROVIDERS = new Set(["gcp"]);
const FETCH_TIMEOUT_MS = 10_000;
const EXPIRY_SKEW_MS = 30_000;
/** The one value with several lines: an unencrypted private key, such as an SFTP login. */
const PRIVATE_KEY =
	/^-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----\n(?:[A-Za-z0-9+/=]+\n)+-----END (?:[A-Z]+ )?PRIVATE KEY-----$/;

/** Keys and tokens are one word, so a stray line cannot end up in a header or a log. */
function usableValue(value: unknown, purpose: string): value is string {
	if (typeof value !== "string" || value.length < 8 || value.length > 8192) return false;
	return !/\s/.test(value) || (purpose === "source" && PRIVATE_KEY.test(value));
}
const KEYCHAIN_SERVICE = "shaleyeah";

const invalid = () => new CredentialError("invalid_reference");
function owned(customer: string, employee: string, owner: CredentialOwner) {
	if (customer !== owner.customerId || employee !== owner.employeeId) throw new CredentialError("credential_denied");
}

const validSegments = (parts: string[]) => parts.every((part) => SEGMENT.test(part));

function parseFile(rest: string): CredentialReference {
	if (!rest.startsWith("/") || rest.split("/").includes("..")) throw invalid();
	return { scheme: "file", backend: "file", path: rest, field: null };
}

function parseSecret(rest: string, owner: CredentialOwner): CredentialReference {
	const [body, field, ...extra] = rest.split("#");
	const parts = body.split("/");
	if (extra.length || parts.length < 4 || !SECRET_BACKENDS.has(parts[0]) || !validSegments(parts.slice(1)))
		throw invalid();
	// Only Vault secrets hold several named fields; a keychain item is one value.
	if (field !== undefined && (parts[0] !== "vault" || !SEGMENT.test(field))) throw invalid();
	owned(parts[1], parts[2], owner);
	const backend = parts[0] as "vault" | "keychain";
	return {
		scheme: "secret",
		backend,
		path: parts.slice(1).join("/"),
		field: field ?? (backend === "vault" ? "value" : null),
	};
}

function parseIdentity(rest: string, owner: CredentialOwner): CredentialReference {
	const parts = rest.split("/");
	if (parts.length !== 3 || !IDENTITY_PROVIDERS.has(parts[0]) || !validSegments(parts.slice(1))) throw invalid();
	owned(parts[1], parts[2], owner);
	return { scheme: "identity", backend: "gcp", path: parts.slice(1).join("/"), field: null };
}

const PARSERS: Record<string, (rest: string, owner: CredentialOwner) => CredentialReference> = {
	file: parseFile,
	secret: parseSecret,
	identity: parseIdentity,
};

/** Parse a reference and check that it belongs to `owner`. */
export function parseCredentialReference(reference: string, owner: CredentialOwner): CredentialReference {
	if (typeof reference !== "string" || reference.length < 1 || reference.length > 512 || /\s/.test(reference))
		throw invalid();
	const colon = reference.indexOf(":");
	const parse = colon < 0 ? undefined : PARSERS[reference.slice(0, colon)];
	if (!parse) throw invalid();
	return parse(reference.slice(colon + 1), owner);
}

export interface CredentialSecret {
	value: string;
	version?: string | null;
	createdAt?: number | null;
	expiresAt?: number | null;
}
export interface CredentialAdapter {
	fetch(reference: CredentialReference, signal: AbortSignal): Promise<CredentialSecret>;
}

/** Development credentials in owner-only local files (the existing `file:` behaviour). */
export function fileAdapter(): CredentialAdapter {
	return { fetch: async (reference) => ({ value: (await readPrivateText(reference.path, 4096)).trim() }) };
}

function httpsOrLoopback(address: string): string {
	const url = new URL(address);
	const host = url.hostname.replace(/^\[|\]$/g, "");
	const loopback = host === "localhost" || (isIP(host) === 4 && host.startsWith("127.")) || host === "::1";
	if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
		throw new CredentialError("invalid_configuration");
	// A loop, not /\/+$/: that pattern backtracks quadratically on long runs of slashes.
	let end = address.length;
	while (address[end - 1] === "/") end--;
	return address.slice(0, end);
}

/** HashiCorp Vault KV version 2: the current version on every fetch; 404 fails closed. */
export function vaultAdapter(options: {
	address: string;
	tokenRef: string;
	mount?: string;
	fetch?: typeof globalThis.fetch;
}): CredentialAdapter {
	const address = httpsOrLoopback(options.address);
	const mount = options.mount ?? "secret";
	if (!options.tokenRef.startsWith("file:/") || !SEGMENT.test(mount))
		throw new CredentialError("invalid_configuration");
	const fetcher = options.fetch ?? globalThis.fetch;
	return {
		async fetch(reference, signal) {
			const token = (await readPrivateText(options.tokenRef.slice(5), 4096)).trim();
			const response = await fetcher(`${address}/v1/${mount}/data/${reference.path}`, {
				headers: { "X-Vault-Token": token },
				redirect: "error",
				signal,
			});
			if (!response.ok) throw new Error("vault read failed");
			const body = (await response.json()) as {
				data: { data: Record<string, string>; metadata?: { version?: number; created_time?: string } };
			};
			const metadata = body.data.metadata ?? {};
			return {
				value: body.data.data[reference.field ?? "value"],
				version: metadata.version === undefined ? null : String(metadata.version),
				createdAt: metadata.created_time ? Date.parse(metadata.created_time) : null,
			};
		},
	};
}

function runCommand(command: string[], signal: AbortSignal): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(command[0], command.slice(1), { signal, timeout: FETCH_TIMEOUT_MS }, (error, stdout) =>
			error ? reject(new Error("keychain lookup failed")) : resolve(stdout),
		);
	});
}

/** The OS keychain for local development: macOS `security` or Linux `secret-tool`. Items
 * use service "shaleyeah" and the reference path (customer/employee/name) as the account. */
export function keychainAdapter(
	options: { platform?: string; run?: (command: string[], signal: AbortSignal) => Promise<string> } = {},
): CredentialAdapter {
	const platform = options.platform ?? process.platform;
	const run = options.run ?? runCommand;
	return {
		async fetch(reference, signal) {
			let command: string[];
			if (platform === "darwin")
				command = ["security", "find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", reference.path, "-w"];
			else if (platform.startsWith("linux"))
				command = ["secret-tool", "lookup", "service", KEYCHAIN_SERVICE, "account", reference.path];
			else throw new Error("no supported keychain on this platform");
			return { value: (await run(command, signal)).trim() };
		},
	};
}

const METADATA_TOKEN = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

/** Keyless Google Cloud identity from the metadata server (GKE workload identity, Cloud Run,
 * Compute Engine): a short-lived OAuth2 access token. No key is stored or read. */
export function gcpIdentityAdapter(
	options: { fetch?: typeof globalThis.fetch; clock?: () => number } = {},
): CredentialAdapter {
	const fetcher = options.fetch ?? globalThis.fetch;
	const clock = options.clock ?? Date.now;
	return {
		async fetch(_reference, signal) {
			const response = await fetcher(METADATA_TOKEN, {
				headers: { "Metadata-Flavor": "Google" },
				redirect: "error",
				signal,
			});
			if (!response.ok) throw new Error("metadata token unavailable");
			const body = (await response.json()) as { access_token: string; expires_in: number };
			return { value: body.access_token, version: "token", expiresAt: clock() + body.expires_in * 1000 };
		},
	};
}

export interface ResolvedCredential {
	value: string;
	version: string | null;
	fingerprint: string;
	expiresAt: number;
}

export interface CredentialAuditEvent {
	kind: "credential.resolution";
	outcome: "resolved" | "denied" | "invalid" | "unavailable";
	owner: CredentialOwner;
	purpose: string;
	referenceDigest: string;
	backend?: string;
	fingerprint?: string;
	version?: string | null;
	rotated?: boolean;
	cached?: boolean;
	ageDays?: number;
	expiresInSeconds?: number;
	warning?: "key_age" | "expiring";
	at: string;
}

export interface CredentialResolver {
	readonly backends: string[];
	resolve(owner: CredentialOwner, reference: string, purpose: string): Promise<string>;
	resolveCredential(owner: CredentialOwner, reference: string, purpose: string): Promise<ResolvedCredential>;
	invalidate(owner: CredentialOwner, reference: string): void;
}

/** A short, non-reversible identifier for audit and per-key usage accounting. */
export const credentialFingerprint = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 16);

export function createCredentialResolver(
	adapters: Partial<Record<CredentialReference["backend"], CredentialAdapter>>,
	options: {
		ttlMs?: number;
		maxAgeDays?: number;
		audit?: (event: CredentialAuditEvent) => void | Promise<void>;
		clock?: () => number;
		maxEntries?: number;
	} = {},
): CredentialResolver {
	const ttl = options.ttlMs ?? 60_000;
	const maxAgeDays = options.maxAgeDays ?? 90;
	const clock = options.clock ?? Date.now;
	const maxEntries = options.maxEntries ?? 128;
	const cache = new Map<string, ResolvedCredential>();
	const lastFingerprint = new Map<string, string>();
	const cacheKey = (owner: CredentialOwner, purpose: string, reference: string) =>
		JSON.stringify([owner.customerId, owner.employeeId, purpose, reference]);

	async function record(event: Omit<CredentialAuditEvent, "at">) {
		if (!options.audit) return;
		try {
			await options.audit({ ...event, at: new Date(clock()).toISOString() });
		} catch {
			// Audit is required once configured: no record, no credential.
			throw new CredentialError("credential_unavailable");
		}
	}

	function health(secret: CredentialSecret, now: number) {
		const result: Pick<CredentialAuditEvent, "ageDays" | "expiresInSeconds" | "warning"> = {};
		if (secret.createdAt) {
			result.ageDays = Math.floor((now - secret.createdAt) / 86_400_000);
			if (result.ageDays > maxAgeDays) result.warning = "key_age";
		}
		if (secret.expiresAt) {
			result.expiresInSeconds = Math.floor((secret.expiresAt - now) / 1000);
			const lifetime = secret.expiresAt - (secret.createdAt ?? now);
			if (lifetime > 86_400_000 && secret.expiresAt - now < 7 * 86_400_000) result.warning = "expiring";
		}
		return result;
	}

	type BaseEvent = Pick<CredentialAuditEvent, "kind" | "owner" | "purpose" | "referenceDigest">;

	// Step 1: the purpose and the reference must be valid and the caller's own.
	async function authorize(owner: CredentialOwner, reference: string, purpose: string, event: BaseEvent) {
		try {
			if (!(CREDENTIAL_PURPOSES as readonly string[]).includes(purpose)) throw new CredentialError("credential_denied");
			return parseCredentialReference(reference, owner);
		} catch (error) {
			const code = error instanceof CredentialError ? error.code : "invalid_reference";
			await record({ ...event, outcome: code === "credential_denied" ? "denied" : "invalid" });
			throw new CredentialError(code);
		}
	}

	// Step 2: read the current value from the backend; anything unusable fails closed.
	async function fetchUsable(parsed: CredentialReference, purpose: string) {
		const adapter = adapters[parsed.backend];
		if (!adapter) throw new Error("backend not configured");
		const secret = await adapter.fetch(parsed, AbortSignal.timeout(FETCH_TIMEOUT_MS));
		if (!usableValue(secret.value, purpose)) throw new Error("unusable credential value");
		return secret;
	}

	// Step 3: cache until the TTL or shortly before the credential itself expires.
	function toResolved(secret: CredentialSecret, now: number): ResolvedCredential {
		const expiry = secret.expiresAt ? secret.expiresAt - EXPIRY_SKEW_MS : Number.POSITIVE_INFINITY;
		return {
			value: secret.value,
			version: secret.version ?? null,
			fingerprint: credentialFingerprint(secret.value),
			expiresAt: Math.min(now + ttl, expiry),
		};
	}
	function store(key: string, resolved: ResolvedCredential) {
		cache.delete(key);
		cache.set(key, resolved);
		while (cache.size > maxEntries) cache.delete(cache.keys().next().value as string);
		if (lastFingerprint.size > maxEntries * 4) lastFingerprint.clear();
		lastFingerprint.set(key, resolved.fingerprint);
	}

	async function resolveCredential(owner: CredentialOwner, reference: string, purpose: string) {
		const event: BaseEvent = {
			kind: "credential.resolution",
			owner: { customerId: owner.customerId, employeeId: owner.employeeId },
			purpose,
			referenceDigest: credentialFingerprint(String(reference)),
		};
		const parsed = await authorize(owner, reference, purpose, event);
		const key = cacheKey(owner, purpose, reference);
		const now = clock();
		const cached = cache.get(key);
		if (cached && cached.expiresAt > now) {
			const { fingerprint, version } = cached;
			await record({ ...event, backend: parsed.backend, outcome: "resolved", cached: true, fingerprint, version });
			return cached;
		}
		let secret: CredentialSecret;
		try {
			secret = await fetchUsable(parsed, purpose);
		} catch {
			cache.delete(key);
			await record({ ...event, backend: parsed.backend, outcome: "unavailable" });
			throw new CredentialError("credential_unavailable");
		}
		const resolved = toResolved(secret, now);
		const previous = lastFingerprint.get(key);
		// Record before caching: if the audit fails, the next call must not find a cached value.
		cache.delete(key);
		await record({
			...event,
			...health(secret, now),
			backend: parsed.backend,
			outcome: "resolved",
			cached: false,
			fingerprint: resolved.fingerprint,
			version: resolved.version,
			rotated: previous !== undefined && previous !== resolved.fingerprint,
		});
		store(key, resolved);
		return resolved;
	}

	return {
		backends: Object.keys(adapters),
		resolveCredential,
		resolve: async (owner, reference, purpose) => (await resolveCredential(owner, reference, purpose)).value,
		invalidate(owner, reference) {
			for (const key of cache.keys()) {
				const [customerId, employeeId, , cachedReference] = JSON.parse(key) as string[];
				if (customerId === owner.customerId && employeeId === owner.employeeId && cachedReference === reference)
					cache.delete(key);
			}
		},
	};
}

/** Adapts the resolver to the connector runtime's `resolveCredential(reference, scope)` hook:
 * a source credential is resolved as the employee named in the source scope. */
export function connectorCredentialResolver(resolver: CredentialResolver) {
	return (reference: string, scope: CredentialOwner) =>
		resolver.resolve({ customerId: scope.customerId, employeeId: scope.employeeId }, reference, "source");
}

/** Keeps the model runtime's bound-owner check: a model profile may only resolve credentials
 * for the employee it was configured for, even for `file:` references that carry no owner. */
export function modelCredentialResolver(boundOwner: CredentialOwner, resolver: CredentialResolver) {
	return async (caller: CredentialOwner, reference: string, purpose: string) => {
		if (caller.customerId !== boundOwner.customerId || caller.employeeId !== boundOwner.employeeId)
			throw new CredentialError("credential_denied");
		return resolver.resolve(caller, reference, purpose);
	};
}

const CONFIG_KEYS = new Set(["version", "ttlSeconds", "maxAgeDays", "vault", "keychain", "gcp", "auditFile"]);

function enabledSection(value: unknown): boolean {
	if (value === undefined) return false;
	const section = value as Record<string, unknown>;
	if (
		typeof section !== "object" ||
		section === null ||
		Object.keys(section).join() !== "enabled" ||
		typeof section.enabled !== "boolean"
	)
		throw new Error("invalid section");
	return section.enabled;
}

function jsonlAudit(file: string) {
	return async (event: CredentialAuditEvent) => {
		const { open } = await import("node:fs/promises");
		const { constants } = await import("node:fs");
		const handle = await open(
			file,
			constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW,
			0o600,
		);
		try {
			await handle.writeFile(`${JSON.stringify(event)}\n`);
			await handle.sync();
		} finally {
			await handle.close();
		}
	};
}

function adaptersFromConfig(config: Record<string, unknown>) {
	const adapters: Partial<Record<CredentialReference["backend"], CredentialAdapter>> = { file: fileAdapter() };
	if (config.vault !== undefined) {
		const vault = config.vault as Record<string, string>;
		if (typeof vault !== "object" || Object.keys(vault).some((key) => !["address", "mount", "tokenRef"].includes(key)))
			throw new Error("invalid vault");
		adapters.vault = vaultAdapter({ address: vault.address, tokenRef: vault.tokenRef, mount: vault.mount });
	}
	if (enabledSection(config.keychain)) adapters.keychain = keychainAdapter();
	if (enabledSection(config.gcp)) adapters.gcp = gcpIdentityAdapter();
	return adapters;
}

/** Build a resolver from an operator's private JSON configuration (docs/credentials.md).
 * Same format as the Python runtime's `credential_resolver_from_config`. */
export async function credentialResolverFromConfig(file: string): Promise<CredentialResolver> {
	try {
		const config = JSON.parse(await readPrivateText(file)) as Record<string, unknown>;
		const ttl = config.ttlSeconds ?? 60;
		const maxAge = config.maxAgeDays ?? 90;
		if (
			Object.keys(config).some((key) => !CONFIG_KEYS.has(key)) ||
			config.version !== "0.1.0" ||
			!Number.isInteger(ttl) ||
			(ttl as number) < 1 ||
			(ttl as number) > 3600 ||
			!Number.isInteger(maxAge) ||
			(maxAge as number) < 1 ||
			(maxAge as number) > 3650 ||
			(config.auditFile !== undefined && (typeof config.auditFile !== "string" || !config.auditFile.startsWith("/")))
		)
			throw new Error("invalid configuration");
		return createCredentialResolver(adaptersFromConfig(config), {
			ttlMs: (ttl as number) * 1000,
			maxAgeDays: maxAge as number,
			audit: config.auditFile ? jsonlAudit(config.auditFile as string) : undefined,
		});
	} catch {
		throw new CredentialError("invalid_configuration");
	}
}
