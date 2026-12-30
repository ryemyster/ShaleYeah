/**
 * The connector runtime: it decides access and verifies evidence; plug-ins only move bytes.
 *
 * Order never changes: current grant, then sign-in, then the grant again, then transport,
 * then an independent hash, revision and date check, then format, then the grant once more
 * before anything is published. Every step is audited, and a failed audit stops the read.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
	type AnyConnectorConfiguration,
	type ConnectorStatus,
	type ContractErrorCode,
	ContractValidationError,
	type PluggableSourceArtifact,
	type PluggableSourceGrant,
	type Scope,
	type SourceArtifact,
	type SourceFetchRequest,
	type SourceGrant,
	type SourceUnit,
	validateConnectorConfiguration,
	validateSourceContract,
} from "@shaleyeah/contracts";
import { createSignIn, type SignIn } from "./auth.js";
import { bounded, cancelled, reject, SourceAccessError, SourceAuthenticationError } from "./errors.js";
import type {
	Dataset,
	SourceAuthProvider,
	SourceBytes,
	SourceDescriptor,
	SourceFormatProfile,
	SourceListPage,
	SourceTransport,
} from "./plugins.js";
import { selectPlugins } from "./selection.js";

export interface SourcePrincipal {
	subjectId: string;
	customerId: string;
	employeeId: string;
	scopes: readonly string[];
}
export interface ConnectorOptions {
	/** Reviewed, installed plug-ins. Configuration selects among them by ID and version. */
	transports: readonly SourceTransport[];
	authProviders?: readonly SourceAuthProvider[];
	formats: readonly SourceFormatProfile[];
	/** Resolve current authority through a server-owned policy boundary on every access/publication. */
	currentGrant: () => Promise<SourceGrant | PluggableSourceGrant>;
	audit: (event: SourceAuditEvent) => Promise<void>;
	resolveCredential?: (reference: string, scope: Scope, signal: AbortSignal) => Promise<string>;
	clock?: () => Date;
}
export type SourceOperationName = "fetch" | "health" | "list";
export interface SourceAuditEvent {
	kind: "source-access";
	stage: "authorize" | "retrieved" | "denied";
	scope: Scope;
	taskRevision: string;
	subjectId: string;
	connectorId: string;
	connectorRevision: string;
	sourceId: string | null;
	sourceRevision: string | null;
	contentHash: string | null;
	operation: SourceOperationName;
	checkedAt: string;
	errorCode: ContractErrorCode | null;
}
export interface FetchedSource {
	artifact: SourceArtifact | PluggableSourceArtifact;
	bytes: Uint8Array;
}

/** What one access is about, for the grant check and its audit events. */
interface Access {
	operation: SourceOperationName;
	principal: SourcePrincipal;
	scope: Scope;
	taskRevision: string;
	sourceId: string | null;
}

const MAX_PAGE = 1000;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function same(left: object, right: object): boolean {
	return (
		Object.entries(left).every(([key, value]) => (right as Record<string, unknown>)[key] === value) &&
		Object.keys(left).length === Object.keys(right).length
	);
}

function errorCode(error: unknown): ContractErrorCode {
	return error instanceof SourceAccessError || error instanceof ContractValidationError
		? error.code
		: "source_unavailable";
}

function verifiedBytes(raw: SourceBytes, source: SourceDescriptor, maxBytes: number): Buffer {
	if (!(raw.bytes instanceof Uint8Array) || !raw.bytes.byteLength || raw.bytes.byteLength > maxBytes)
		reject("source_unavailable");
	const bytes = Buffer.from(raw.bytes);
	const { hash, revision, asOf } = source.evidence;
	if (sha256(bytes) !== hash.value || raw.revision !== revision || raw.asOf !== asOf) reject("revision_mismatch");
	return bytes;
}

function checkPage(page: SourceListPage, limit: number): SourceListPage {
	const text = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 4096;
	const valid =
		Array.isArray(page.entries) &&
		page.entries.length <= limit &&
		page.entries.every((entry) => text(entry.locator)) &&
		(page.nextCursor === null || text(page.nextCursor));
	if (!valid) reject("source_unavailable");
	return structuredClone(page);
}

export function createConnectorRuntime(value: unknown, options: ConnectorOptions) {
	const config: AnyConnectorConfiguration = structuredClone(validateConnectorConfiguration(value));
	const { manifest, scope, taskRevision } = config;
	const { limits } = manifest;
	const { transport, auth, formats, adapterRef } = selectPlugins(config, options);
	const clock = options.clock ?? (() => new Date());
	const issued = new WeakMap<FetchedSource, string>();
	const signIn: SignIn | null =
		auth &&
		createSignIn({
			provider: auth.provider,
			settings: auth.settings,
			scope,
			clock,
			resolve: async (signal) => {
				const credential = await options.resolveCredential?.(auth.credentialRef, structuredClone(scope), signal);
				return credential || reject("access_denied");
			},
		});

	const deadline = () => AbortSignal.timeout(limits.timeoutMs);
	const within = (signal?: AbortSignal) => (signal ? AbortSignal.any([signal, deadline()]) : deadline());

	function sourceFor(id: string): SourceDescriptor {
		return config.sources.find((item) => item.evidence.id === id) ?? reject("access_denied");
	}

	async function emit(
		stage: SourceAuditEvent["stage"],
		access: Access,
		signal: AbortSignal,
		code: ContractErrorCode | null = null,
	): Promise<void> {
		const source = config.sources.find((item) => item.evidence.id === access.sourceId);
		const event: SourceAuditEvent = {
			kind: "source-access",
			stage,
			scope: structuredClone(scope),
			taskRevision,
			subjectId: access.principal.subjectId,
			connectorId: manifest.id,
			connectorRevision: manifest.revision,
			sourceId: source?.evidence.id ?? null,
			sourceRevision: source?.evidence.revision ?? null,
			contentHash: stage === "retrieved" ? (source?.evidence.hash.value ?? null) : null,
			operation: access.operation,
			checkedAt: clock().toISOString(),
			errorCode: code,
		};
		try {
			await bounded(() => options.audit(event), signal);
		} catch {
			reject("source_unavailable");
		}
	}

	/** The one place that grants access. It asks for the current grant every time. */
	async function authorize(access: Access, signal: AbortSignal): Promise<void> {
		const { principal, operation } = access;
		cancelled(signal);
		if (principal.customerId !== scope.customerId || principal.employeeId !== scope.employeeId) reject("access_denied");
		const grant = await bounded(options.currentGrant, signal);
		cancelled(signal);
		// Validate the new grant with the same private schema; it cannot replace source descriptors.
		validateConnectorConfiguration({ ...config, grant });
		const operations: readonly string[] = grant.operations;
		const allowed: readonly string[] = manifest.allowedOperations;
		const permitted =
			!grant.revoked &&
			Date.parse(grant.expiresAt) > clock().getTime() &&
			grant.subjectId === principal.subjectId &&
			same(grant.scope, access.scope) &&
			grant.taskRevision === access.taskRevision &&
			(access.sourceId === null || grant.sourceIds.includes(access.sourceId)) &&
			operations.includes(operation) &&
			allowed.includes(operation) &&
			[...grant.requiredScopes, ...manifest.requiredScopes].every((item) => principal.scopes.includes(item));
		if (!permitted) reject("access_denied");
		if (access.sourceId !== null && !same(sourceFor(access.sourceId).evidence.usagePolicy, grant.usagePolicy))
			reject("access_denied");
		await emit("authorize", access, signal);
	}

	/** Run a read; whatever goes wrong is audited as denied and becomes a safe error. */
	async function audited<T>(access: Access, signal: AbortSignal, run: () => Promise<T>): Promise<T> {
		try {
			return await bounded(run, signal);
		} catch (error) {
			const code = errorCode(error);
			await emit("denied", access, deadline(), code);
			reject(code);
		}
	}

	/** Sign in, check the grant again, then call the transport. A refused credential is
	 * replaced once, because a token can be withdrawn before its stated expiry. */
	async function transported<T>(
		access: Access,
		signal: AbortSignal,
		call: (credential: Awaited<ReturnType<SignIn["credential"]>> | undefined) => Promise<T>,
	): Promise<T> {
		for (let retry = false; ; retry = true) {
			const credential = await signIn?.credential(access.sourceId, signal);
			cancelled(signal);
			await authorize(access, signal);
			try {
				return await call(credential);
			} catch (error) {
				if (!(error instanceof SourceAuthenticationError) || !signIn || retry) throw error;
				signIn.forget(access.sourceId);
			}
		}
	}

	function request(id: string): SourceFetchRequest {
		const source = sourceFor(id);
		return {
			kind: "source-fetch-request",
			contractVersion: "0.1.0",
			scope: structuredClone(scope),
			taskRevision,
			connectorRef: { id: manifest.id, revision: manifest.revision },
			sourceRef: { id, revision: source.evidence.revision },
			operation: "fetch",
			expectedUnits: structuredClone(source.units),
		};
	}

	function accessFor(input: SourceFetchRequest, principal: SourcePrincipal): Access {
		return {
			operation: input.operation === "health" ? "health" : "fetch",
			principal,
			scope: input.scope,
			taskRevision: input.taskRevision,
			sourceId: input.sourceRef?.id ?? null,
		};
	}

	/** The request must be for this connector, task and exact source revision. */
	function checkRequest(input: SourceFetchRequest): SourceDescriptor {
		const parsed = validateSourceContract(input, { expectedScope: scope, expectedTaskRevision: taskRevision });
		if (parsed.kind !== "source-fetch-request") reject("invalid_contract");
		if (input.connectorRef.id !== manifest.id || input.connectorRef.revision !== manifest.revision)
			reject("access_denied");
		return sourceFor(input.sourceRef.id);
	}

	function checkAge(source: SourceDescriptor): void {
		const age = clock().getTime() - Date.parse(source.evidence.asOf);
		if (age < 0 || age > limits.maxAgeSeconds * 1000) reject("stale_evidence");
	}

	function checkFormat(bytes: Buffer, source: SourceDescriptor, expected: SourceUnit[]) {
		const profile = formats.get(source.format) ?? reject("unsupported_capability");
		let units: SourceUnit[];
		try {
			units = profile.inspect(bytes, source);
		} catch {
			// Verified bytes that violate their declared format need correction, not a network retry.
			return reject("conflicting_evidence");
		}
		if (!expected.every((unit) => units.some((actual) => same(unit, actual)))) reject("conflicting_evidence");
		return { units, parserRef: profile.parserRef };
	}

	function publish(source: SourceDescriptor, raw: SourceBytes, bytes: Buffer, checked: ReturnType<typeof checkFormat>) {
		const hash = sha256(bytes);
		const record = validateSourceContract({
			kind: "source-artifact",
			contractVersion: source.format === "las" || source.format === "csv" ? "0.1.0" : "0.2.0",
			scope,
			taskRevision,
			connectorRef: { id: manifest.id, revision: manifest.revision },
			adapterRef,
			sourceKind: source.sourceKind,
			evidence: source.evidence,
			artifact: { id: source.evidence.id, revision: hash, uri: `urn:sha256:${hash}` },
			retrievedAt: clock().toISOString(),
			format: source.format,
			...checked,
			jurisdiction: source.jurisdiction,
			byteLength: bytes.byteLength,
			accessNotes: source.accessNotes,
			licenseNotes: source.licenseNotes,
			revisionOrigin: raw.revisionOrigin,
		});
		return record.kind === "source-artifact" ? structuredClone(record) : reject("invalid_contract");
	}

	async function fetchSource(
		input: SourceFetchRequest,
		principal: SourcePrincipal,
		signal?: AbortSignal,
	): Promise<FetchedSource> {
		const execution = within(signal);
		const access = accessFor(input, principal);
		return audited(access, execution, async () => {
			const source = checkRequest(input);
			await authorize(access, execution);
			if (source.evidence.revision !== input.sourceRef.revision) reject("revision_mismatch");
			checkAge(source);
			const raw = await transported(access, execution, (credential) =>
				transport.fetch(structuredClone(source), { maxBytes: limits.maxBytes, credential, signal: execution }),
			);
			cancelled(execution);
			const bytes = verifiedBytes(raw, source, limits.maxBytes);
			const checked = checkFormat(bytes, source, input.expectedUnits);
			await authorize(access, execution);
			const result = { artifact: publish(source, raw, bytes, checked), bytes };
			await emit("retrieved", access, execution);
			issued.set(result, JSON.stringify(result.artifact));
			return result;
		});
	}

	/** One page of what the configured location holds, for the operator who registers sources.
	 * It returns private locations, so it needs its own permission and never reaches a model. */
	async function list(
		principal: SourcePrincipal,
		page: { cursor?: string | null; limit?: number } = {},
		signal?: AbortSignal,
	): Promise<SourceListPage> {
		const execution = within(signal);
		const { cursor = null, limit = 100 } = page;
		const access: Access = { operation: "list", principal, scope, taskRevision, sourceId: null };
		return audited(access, execution, async () => {
			if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) reject("invalid_contract");
			await authorize(access, execution);
			const read = transport.list ?? reject("unsupported_capability");
			const found = await transported(access, execution, (credential) =>
				read({ cursor, limit, credential, signal: execution }),
			);
			const result = checkPage(found, limit);
			await authorize(access, execution);
			await emit("retrieved", access, execution);
			return result;
		});
	}

	async function health(
		input: SourceFetchRequest,
		principal: SourcePrincipal,
		signal?: AbortSignal,
	): Promise<ConnectorStatus> {
		let failure: ContractErrorCode | null = null;
		try {
			if (input.operation !== "health") reject("invalid_contract");
			await fetchSource(input, principal, signal);
		} catch (error) {
			failure = error instanceof SourceAccessError ? error.code : "source_unavailable";
		}
		const denied = failure !== null && ["access_denied", "authority_denied", "scope_mismatch"].includes(failure);
		const record = validateSourceContract({
			kind: "connector-status",
			contractVersion: "0.1.0",
			scope: input.scope,
			taskRevision: input.taskRevision,
			connectorRef: input.connectorRef,
			sourceRef: input.sourceRef,
			checkedAt: clock().toISOString(),
			status: failure === null ? "ready" : denied ? "denied" : "unavailable",
			errorCode: failure,
		});
		return record.kind === "connector-status" ? record : reject("invalid_contract");
	}

	/** Give a parser a private, read-only copy of exactly the verified bytes. Its result is
	 * released only if the grant still holds when it finishes; the copy is always removed. */
	async function withSnapshot<T>(
		result: FetchedSource,
		principal: SourcePrincipal,
		run: (file: string) => Promise<T>,
		signal?: AbortSignal,
	): Promise<T> {
		if (issued.get(result) !== JSON.stringify(result.artifact)) reject("invalid_contract");
		const access = accessFor(request(result.artifact.evidence.id), principal);
		const permit = () => {
			const execution = within(signal);
			return audited(access, execution, () => authorize(access, execution));
		};
		await permit();
		if (sha256(result.bytes) !== result.artifact.evidence.hash.value) reject("revision_mismatch");
		const directory = await fs.mkdtemp(path.join(os.tmpdir(), "shaleyeah-source-"));
		try {
			await fs.chmod(directory, 0o700);
			const file = path.join(directory, `input.${result.artifact.format}`);
			await fs.writeFile(file, result.bytes, { mode: 0o400, flag: "wx" });
			const output = await run(file);
			await permit();
			return output;
		} finally {
			await fs.rm(directory, { recursive: true, force: true });
		}
	}

	/** What a fetched file holds: its layers, fields and coverage, without any interpretation. */
	async function describe(result: FetchedSource, principal: SourcePrincipal, signal?: AbortSignal): Promise<Dataset> {
		if (issued.get(result) !== JSON.stringify(result.artifact)) reject("invalid_contract");
		const source = sourceFor(result.artifact.evidence.id);
		const access = accessFor(request(source.evidence.id), principal);
		const execution = within(signal);
		return audited(access, execution, async () => {
			await authorize(access, execution);
			if (sha256(result.bytes) !== source.evidence.hash.value) reject("revision_mismatch");
			return formats.get(source.format)?.describe?.(result.bytes, source) ?? reject("unsupported_capability");
		});
	}

	/** The configured sources that this principal may fetch now. None of them is fetched. An employee that names a source
	 * wrongly gets these names, and learns nothing about any other. */
	async function permitted(
		principal: SourcePrincipal,
		signal?: AbortSignal,
	): Promise<{ id: string; format: SourceDescriptor["format"] }[]> {
		const execution = within(signal);
		const found = [];
		for (const { evidence, format } of config.sources) {
			try {
				await authorize(accessFor(request(evidence.id), principal), execution);
				found.push({ id: evidence.id, format });
			} catch {
				cancelled(execution);
			}
		}
		return found;
	}

	/** Match a tool's path argument to a configured source; it can never name anything else. */
	function requestForPath(locator: string): SourceFetchRequest {
		const source = config.sources.find(
			(item) =>
				[item.evidence.id, item.evidence.uri, item.locator].includes(locator) || transport.names?.(item, locator),
		);
		return request((source ?? reject("access_denied")).evidence.id);
	}

	return { request, requestForPath, permitted, fetch: fetchSource, list, health, withSnapshot, describe };
}
export type ConnectorRuntime = ReturnType<typeof createConnectorRuntime>;
