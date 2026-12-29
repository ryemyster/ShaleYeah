import { createHash, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, realpathSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type ContextManifest,
	type ReviewDecision,
	type ReviewRequest,
	type SharedKnowledgeRef,
	type TaskAssignment,
	validateContract,
	type WorkProduct,
} from "@shaleyeah/contracts";
import {
	type AutonomyPolicy,
	type AutonomySettings,
	validateAutonomySettings,
	validateAutonomyStop,
} from "@shaleyeah/contracts/autonomy";
import { type EmployeeEvent, redactEvent } from "@shaleyeah/contracts/events";
import { z } from "zod";
import { type ActionConsequence, approvingPolicy, decideAutonomy, policyApprover } from "./autonomy.js";

const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
const versioned = z.object({ id, version: id }).strict();
const principalSchema = z
	.object({ subjectId: id, customerId: id, employeeId: id, scopes: z.array(id).min(1).max(256) })
	.strict();
const policySchema = z
	.object({
		version: z.literal("0.1.0"),
		qualification: z.enum(["fixture", "live"]).default("fixture"),
		id,
		revision: id,
		task: z.unknown(),
		requester: principalSchema,
		reviewerIds: z.array(id).min(1).max(32),
		operation: id,
		destination: id,
		expiresAt: z.iso.datetime(),
		grantTtlSeconds: z.number().int().min(1).max(86400),
		maxPacketBytes: z.number().int().min(1024).max(8_000_000),
		maxRecords: z.number().int().min(1).max(10000),
		revoked: z.boolean(),
		requiredGates: z.array(z.enum(["no-blockers", "evidence-present", "eval-present"])),
		allowedUsagePolicies: z.array(versioned).min(1).max(32),
		contextPolicy: versioned,
		retentionPolicy: versioned,
	})
	.strict();
export type ReviewPolicy = Omit<z.infer<typeof policySchema>, "task"> & { task: TaskAssignment };
export const reviewExecutionSchema = z
	.object({ reviewId: id, packetDigest: z.string().regex(/^[a-f0-9]{64}$/), grantId: id })
	.strict();
const reviewMeasurements = z
	.object({
		humanReviewSeconds: z.number().min(0).max(86400).optional(),
		corrections: z.number().int().min(0).max(1000000).optional(),
	})
	.strict();
const scorecardAnswer = z.object({
	status: z.enum(["passed", "regressed", "insufficient_evidence"]),
	policy: z.object({ id: z.string(), revision: z.string() }).strict(),
});
export interface ReviewCandidate {
	work: unknown;
	context: unknown;
	evaluations: { id: string; revision: string; result: string; failures: string[] }[];
	[key: string]: unknown;
}
type Candidate = ReviewCandidate & { work: WorkProduct; context: ContextManifest };
export interface ReviewPrincipal {
	subjectId: string;
	customerId: string;
	employeeId: string;
	scopes: readonly string[];
}
export interface ReviewSourceSnapshot {
	artifact: {
		artifact: WorkProduct["artifact"];
		evidence: WorkProduct["evidence"][number];
		retrievedAt?: string;
		sharedKnowledge?: SharedKnowledgeRef;
	};
	bytes: Uint8Array;
}
export interface ReviewSources {
	request(id: string): unknown;
	fetch(request: unknown, principal: ReviewPrincipal, signal?: AbortSignal): Promise<ReviewSourceSnapshot>;
}
/**
 * What the reviewer's packet keeps of a source. Text is kept in full. A binary file, such as a map
 * database, is named with its size and hash; the hash still ties the review to those exact bytes.
 */
function snapshotText({ artifact, bytes }: ReviewSourceSnapshot): string {
	try {
		const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		if (!text.includes("\0")) return text;
	} catch {
		// Not text, so it is described below.
	}
	return `(binary source, ${bytes.byteLength} bytes, SHA-256 ${artifact.evidence.hash.value})`;
}
export interface ReviewRoleAdapter {
	id: string;
	operation: string;
	destination: string;
	humanScope: string;
	employeeScopes: string[];
	packetVersion: string;
	requestedDecision: string;
	payloadKey: string;
	parseCandidate(input: unknown): ReviewCandidate;
	payload(candidate: ReviewCandidate): unknown;
	sourceId(candidate: ReviewCandidate): string;
	validateCandidate?(candidate: ReviewCandidate, policy: ReviewPolicy, sources: ReviewSourceSnapshot[]): Promise<void>;
	validateContext?(context: ContextManifest, work: WorkProduct, sources: ReviewSourceSnapshot[]): void;
	/** What the action does. Unless this is `private-record`, a person has to approve it (ADR 0005). */
	consequence?: ActionConsequence;
	/** Whether this work asks its reviewer to decide something. Then no policy covers it, whatever its limits say. */
	asksPerson?(payload: unknown): boolean;
}
type State = "awaiting-review" | "changes-requested" | "approved" | "completed" | "rejected" | "superseded" | "expired";
interface Packet extends Candidate {
	version: string;
	task: TaskAssignment;
	requester: ReviewPrincipal;
	policyDigest: string;
	sources: { artifact: ReviewSourceSnapshot["artifact"]; text: string }[];
	action: { operation: string; destination: string; arguments: unknown };
	request: ReviewRequest;
	expiresAt: string;
}
interface Row {
	id: string;
	digest: string;
	namespace: string;
	packet: string | null;
	state: State;
	grant: string | null;
	decision: string | null;
	outcome: string | null;
	expires: string;
	qualification_hash: string | null;
}
export interface QualificationInput {
	packetDigest: string;
	workProduct: WorkProduct;
	qualification: "fixture" | "live";
}
/** What a host supplies so that an owner's policy can approve work. Without it, people do. */
export interface AutonomyOptions {
	/** Who may change the policies, read from the operator's settings each time. */
	ownerIds: () => Promise<readonly string[]>;
	/** The stop switch, read before each use. If it cannot be read, a person decides. */
	stop: () => Promise<unknown>;
	/** Asks the scorecard gate about the version that made this work. */
	scorecard?: (work: { contextRef: { id: string; revision: string } }, signal?: AbortSignal) => Promise<unknown>;
	/** Tells the owner about an approval before it takes effect. If that fails, a person decides. */
	notify?: (approval: { reviewId: string; policy: { id: string; revision: string } }) => Promise<void>;
}
/** How each decision reads in the review's state and in its event. */
const DECIDED = {
	approve: { state: "approved", event: "approved" },
	reject: { state: "rejected", event: "rejected" },
	request_changes: { state: "changes-requested", event: "revision-requested" },
} as const;
interface DecisionDetails {
	choice: ReviewDecision["decision"];
	reason: string;
	approverId: string;
	measured: { humanReviewSeconds?: number; corrections?: number };
	/** What kind of evidence this deployment uses, for the event. */
	level: "fixture" | "live";
	qualification?: { hash: string; expiresAt: string };
	autonomy?: AutonomyPolicy;
}
export interface EmployeeReviewOptions {
	autonomy?: AutonomyOptions;
	/** Trusted verifier, never selected from role/model arguments. Required before approve/execute. */
	qualificationGuard?: (input: QualificationInput, signal?: AbortSignal) => Promise<unknown>;
	maxAuditRecords?: number;
	sources: ReviewSources;
	currentPolicy: () => Promise<unknown>;
	/** Trusted host scanner: reject secrets before persistence or any preview. No model-selected guard. */
	contentGuard: (text: string) => Promise<boolean>;
	clock?: () => Date;
	/** Host test/failure-injection seam; never part of the wire/config protocol. */
	beforeCommit?: (stage: string) => void;
}
/** Whether everything that was recalled for this work came from this employee's own memory. The reviewer
 * sees it. It is not evidence, and what another employee shares needs its own checks (#833). */
export function recalledOwnFindings(context: ContextManifest, work: WorkProduct): boolean {
	return context.sharedKnowledge.every(({ origin }) => origin.employeeId === work.scope.employeeId);
}
/** Whether the context holds exactly this work and its complete evidence. The order may differ, because a
 * catalog ranks its sources. An ID alone is never enough. Skills and earlier turns may be there too. */
export function bindsExactWork(context: ContextManifest, work: WorkProduct): boolean {
	const { selectedEvidence } = context;
	const ordered = (values: unknown[]) => reviewJson(values.map(reviewJson).sort());
	return (
		new Set(selectedEvidence.map(({ id }) => id)).size === selectedEvidence.length &&
		ordered(selectedEvidence) === ordered(work.evidence) &&
		reviewJson(draftRefs(context)) === reviewJson([work.artifact])
	);
}

export class ReviewError extends Error {
	constructor(public readonly code: string) {
		super(`Employee review blocked: ${code}`);
		this.name = "ReviewError";
	}
}
function deny(code: string): never {
	throw new ReviewError(code);
}
/** Versioned JSON representation, sorted object keys, ordered arrays, finite JSON values only. */
export function reviewJson(value: unknown, depth = 0): string {
	if (depth > 64) deny("invalid_packet");
	if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
	if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map((item) => reviewJson(item, depth + 1)).join(",")}]`;
	if (typeof value === "object" && value && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${reviewJson((value as Record<string, unknown>)[key], depth + 1)}`)
			.join(",")}}`;
	}
	return deny("invalid_packet");
}
/**
 * The working records that a draft may rest on. Skills, lessons and earlier conversation turns are
 * left out: they shaped the draft but prove nothing, and the reviewer sees them in the packet.
 */
export function draftRefs(context: ContextManifest): ContextManifest["workingArtifactRefs"] {
	return context.workingArtifactRefs.filter((ref) => !/^(?:skill|lesson|turn)\./.test(ref.id));
}
const digest = (value: unknown) => createHash("sha256").update(reviewJson(value)).digest("hex");
const equal = (left: unknown, right: unknown) => reviewJson(left) === reviewJson(right);
const expired = (timestamp: string, now: string) => Date.parse(timestamp) <= Date.parse(now);

export function parseEmployeeReviewPolicy(value: unknown, role: ReviewRoleAdapter): ReviewPolicy {
	const parsed = policySchema.parse(value);
	if (!role || parsed.operation !== role.operation || parsed.destination !== role.destination) deny("invalid_policy");
	const task = validateContract(parsed.task);
	if (
		task.kind !== "task-assignment" ||
		parsed.requester.customerId !== task.scope.customerId ||
		parsed.requester.employeeId !== task.scope.employeeId ||
		parsed.reviewerIds.includes(parsed.requester.subjectId)
	)
		deny("invalid_policy");
	return { ...parsed, task };
}

/** Durable bounded supervision state. The executing backend owns this store; ADK messages grant nothing. */
export class EmployeeReviewWorkflow {
	private readonly db: DatabaseSync;
	private readonly root: string;
	private readonly rootIdentity: { dev: number; ino: number };
	private readonly fileIdentity: { dev: number; ino: number };
	private closed = false;
	constructor(
		directory: string,
		private readonly options: EmployeeReviewOptions,
		private readonly role: ReviewRoleAdapter,
	) {
		if (
			!role ||
			typeof role.parseCandidate !== "function" ||
			typeof role.payload !== "function" ||
			typeof role.sourceId !== "function" ||
			!role.employeeScopes.length ||
			typeof options.contentGuard !== "function" ||
			typeof options.currentPolicy !== "function"
		)
			deny("configuration");
		if (
			!Number.isSafeInteger(options.maxAuditRecords ?? 100000) ||
			(options.maxAuditRecords ?? 100000) < 1 ||
			(options.maxAuditRecords ?? 100000) > 1000000
		)
			deny("configuration");
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		const root = lstatSync(directory);
		if (
			!root.isDirectory() ||
			root.isSymbolicLink() ||
			root.mode & 0o077 ||
			(process.getuid && root.uid !== process.getuid())
		)
			deny("storage_policy");
		this.root = realpathSync(directory);
		this.rootIdentity = { dev: root.dev, ino: root.ino };
		const file = path.join(this.root, "review.sqlite");
		const fd = openSync(
			file,
			constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK,
			0o600,
		);
		try {
			const stat = fstatSync(fd);
			if (!stat.isFile() || stat.nlink !== 1 || stat.mode & 0o077 || (process.getuid && stat.uid !== process.getuid()))
				deny("storage_policy");
			this.fileIdentity = { dev: stat.dev, ino: stat.ino };
		} finally {
			closeSync(fd);
		}
		this.db = new DatabaseSync(file);
		this.db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, digest TEXT NOT NULL, namespace TEXT NOT NULL, packet TEXT, state TEXT NOT NULL, grant TEXT, decision TEXT, outcome TEXT, expires TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS heads(namespace TEXT PRIMARY KEY, digest TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS artifacts(identity TEXT PRIMARY KEY, digest TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS findings(id TEXT PRIMARY KEY, review_id TEXT UNIQUE NOT NULL, body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS autonomy(number INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, set_by TEXT NOT NULL, set_at TEXT NOT NULL);`);
		if (
			!this.db
				.prepare("PRAGMA table_info(reviews)")
				.all()
				.some((column) => column.name === "qualification_hash")
		)
			this.db.exec("ALTER TABLE reviews ADD COLUMN qualification_hash TEXT");
		this.storage();
	}
	close() {
		if (!this.closed) {
			this.db.close();
			this.closed = true;
		}
	}
	private now() {
		return (this.options.clock?.() ?? new Date()).toISOString();
	}
	private storage() {
		if (this.closed) deny("storage_unavailable");
		for (const [file, identity, directory] of [
			[this.root, this.rootIdentity, true],
			[path.join(this.root, "review.sqlite"), this.fileIdentity, false],
		] as const) {
			const stat = lstatSync(file);
			if (
				stat.dev !== identity.dev ||
				stat.ino !== identity.ino ||
				stat.isSymbolicLink() ||
				stat.mode & 0o077 ||
				(process.getuid && stat.uid !== process.getuid()) ||
				(directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)
			)
				deny("storage_policy");
		}
	}
	private transaction<T>(stage: string, run: () => T): T {
		this.storage();
		this.db.exec("BEGIN IMMEDIATE");
		try {
			const value = run();
			this.options.beforeCommit?.(stage);
			this.db.exec("COMMIT");
			return value;
		} catch (error) {
			this.db.exec("ROLLBACK");
			if (error instanceof ReviewError) throw error;
			return deny("audit_unavailable");
		}
	}
	private audit(operation: string, outcome: string, who: ReviewPrincipal, reviewId?: string, details: object = {}) {
		if (
			Number(this.db.prepare("SELECT COUNT(*) AS count FROM audit").get()?.count) >=
			(this.options.maxAuditRecords ?? 100000)
		)
			deny("audit_capacity");
		const row = reviewId ? this.db.prepare("SELECT namespace,digest FROM reviews WHERE id=?").get(reviewId) : undefined;
		const event = {
			id: randomUUID(),
			observedAt: this.now(),
			operation,
			outcome,
			principalRef: digest({ subjectId: who.subjectId, customerId: who.customerId }),
			...(reviewId ? { reviewRef: digest(reviewId) } : {}),
			...(row ? { scopeRef: row.namespace, packetDigest: row.digest } : {}),
			...details,
		};
		this.db.prepare("INSERT INTO audit VALUES (?, ?)").run(event.id, reviewJson(event));
	}
	private async guarded<T>(operation: string, who: ReviewPrincipal, run: () => Promise<T>): Promise<T> {
		try {
			return await run();
		} catch (error) {
			const code = error instanceof ReviewError ? error.code : "verification_unavailable";
			this.transaction("deny", () => this.audit(operation, code, who));
			return deny(code);
		}
	}
	/** The operator's settings as they are now, even if the task has ended. */
	private async settings() {
		return parseEmployeeReviewPolicy(await this.options.currentPolicy(), this.role);
	}
	private async policy() {
		this.storage();
		const policy = await this.settings();
		if (
			policy.revoked ||
			expired(policy.expiresAt, this.now()) ||
			["cancelled", "failed", "completed"].includes(policy.task.status)
		)
			deny("authority_denied");
		return policy;
	}
	private namespace(policy: ReviewPolicy) {
		return digest({ scope: policy.task.scope, subjectId: policy.requester.subjectId });
	}
	private identity(who: ReviewPrincipal, policy: ReviewPolicy, human: boolean) {
		const principal = principalSchema.parse(who);
		if (
			principal.customerId !== policy.task.scope.customerId ||
			principal.employeeId !== policy.task.scope.employeeId ||
			(human
				? !policy.reviewerIds.includes(principal.subjectId) || !principal.scopes.includes(this.role.humanScope)
				: principal.subjectId !== policy.requester.subjectId ||
					policy.requester.scopes.some((scope) => !principal.scopes.includes(scope)) ||
					this.role.employeeScopes.some(
						(scope) => !principal.scopes.includes(scope) || !policy.requester.scopes.includes(scope),
					))
		)
			deny("authority_denied");
	}
	private row(reviewId: string): Row {
		id.parse(reviewId);
		this.storage();
		const row = this.db.prepare("SELECT * FROM reviews WHERE id=?").get(reviewId) as unknown as Row | undefined;
		if (!row) deny("review_unavailable");
		return row;
	}
	private head(namespace: string): string | null {
		return (
			(this.db.prepare("SELECT digest FROM heads WHERE namespace=?").get(namespace)?.digest as string | undefined) ??
			null
		);
	}
	private packet(row: Row): Packet {
		if (!row.packet) deny("expired");
		const packet: Packet = JSON.parse(row.packet);
		if (digest(packet) !== row.digest) deny("integrity_mismatch");
		return packet;
	}
	private receipt(row: Row) {
		return {
			reviewId: row.id,
			packetDigest: row.digest,
			state: row.state,
			expiresAt: row.expires,
			...(row.grant && ["approved", "completed"].includes(row.state) ? { grantId: row.grant } : {}),
			...(row.outcome ? { outcome: JSON.parse(row.outcome) } : {}),
			...(this.policyApproval(row) ? { approver: "policy", policyRef: this.policyApproval(row) } : {}),
		};
	}
	/** The policy that approved this review, if no person has decided since. */
	private policyApproval(row: Row) {
		if (!row.decision || !["approved", "completed"].includes(row.state)) return undefined;
		return approvingPolicy((JSON.parse(row.decision) as ReviewDecision).reviewer.principalId);
	}
	private async fresh(row: Row, policy: ReviewPolicy, signal?: AbortSignal) {
		const packet = this.packet(row);
		if (
			packet.version !== this.role.packetVersion ||
			row.namespace !== this.namespace(policy) ||
			packet.policyDigest !== digest(policy) ||
			row.digest !== this.head(row.namespace)
		)
			deny("revision_mismatch");
		if (expired(row.expires, this.now()) || expired(packet.context.retention.expiresAt, this.now())) deny("expired");
		const sources = await this.sources(packet.work, policy, signal);
		this.validateContext(
			packet.context,
			packet.work,
			sources.map(({ artifact, text }) => ({ artifact, bytes: new TextEncoder().encode(text) })),
		);
		if (this.role.validateCandidate)
			await this.role.validateCandidate(
				{
					work: packet.work,
					context: packet.context,
					evaluations: packet.evaluations,
					[this.role.payloadKey]: packet[this.role.payloadKey],
				},
				policy,
				sources.map(({ artifact, text }) => ({ artifact, bytes: new TextEncoder().encode(text) })),
			);
		const stable = (values: Packet["sources"]) =>
			values.map(({ artifact, text }) => ({ artifact: { ...artifact, retrievedAt: artifact.evidence.asOf }, text }));
		if (!equal(stable(sources), stable(packet.sources))) deny("source_changed");
		if (!(await this.options.contentGuard(reviewJson(packet)))) deny("unsafe_content");
		// No asynchronous action follows this final policy check before the local transaction.
		if (!equal(await this.policy(), policy)) deny("revision_mismatch");
		return packet;
	}
	private async sources(work: WorkProduct, policy: ReviewPolicy, signal?: AbortSignal) {
		if (!work.evidence.length || work.evidence.length > 32) deny("missing_evidence");
		const sources = [];
		let totalBytes = 0;
		for (const evidence of work.evidence) {
			if (!policy.allowedUsagePolicies.some((permitted) => equal(permitted, evidence.usagePolicy)))
				deny("source_use_denied");
			const fetched = await this.options.sources.fetch(
				this.options.sources.request(evidence.id),
				policy.requester,
				signal,
			);
			if (!equal(fetched.artifact.evidence, evidence)) deny("source_changed");
			const text = snapshotText(fetched);
			totalBytes += Buffer.byteLength(text);
			if (totalBytes > policy.maxPacketBytes) deny("packet_limit");
			sources.push({ artifact: fetched.artifact, text });
		}
		return sources;
	}
	private validateContext(context: ContextManifest, work: WorkProduct, sources: ReviewSourceSnapshot[]) {
		if (this.role.validateContext) this.role.validateContext(context, work, sources);
		else if (!equal(context.selectedEvidence, work.evidence) || context.sharedKnowledge.length)
			deny("unverified_inputs");
	}
	async prepare(input: unknown, who: ReviewPrincipal, expectedHead: string | null, signal?: AbortSignal) {
		return this.guarded("prepare", who, async () => {
			const { reviewId } = await this.submit(input, who, expectedHead, signal);
			return this.tryPolicy(this.row(reviewId), who, signal);
		});
	}
	private async submit(input: unknown, who: ReviewPrincipal, expectedHead: string | null, signal?: AbortSignal) {
		if (signal?.aborted) deny("cancelled");
		const policy = await this.policy();
		this.identity(who, policy, false);
		if (Buffer.byteLength(reviewJson(input)) > policy.maxPacketBytes) deny("packet_limit");
		const candidate = this.role.parseCandidate(input);
		const expected = { expectedScope: policy.task.scope, expectedTaskRevision: policy.task.revision };
		const work = validateContract(candidate.work, expected);
		const context = validateContract(candidate.context, expected);
		if (
			work.kind !== "work-product" ||
			context.kind !== "context-manifest" ||
			work.status !== "ready_for_review" ||
			work.review.status !== "unreviewed" ||
			work.review.decisionRefs.length
		)
			deny("invalid_draft");
		if (
			!equal(work.inputs, policy.task.inputs) ||
			!equal(context.contextPolicy, policy.contextPolicy) ||
			!equal(context.retention.policy, policy.retentionPolicy) ||
			draftRefs(context).some((ref) => !equal(ref, work.artifact)) ||
			expired(context.retention.expiresAt, this.now())
		)
			deny("unverified_inputs");
		const sources = await this.sources(work, policy, signal);
		this.validateContext(
			context,
			work,
			sources.map(({ artifact, text }) => ({ artifact, bytes: new TextEncoder().encode(text) })),
		);
		if (this.role.validateCandidate)
			await this.role.validateCandidate(
				{ ...candidate, work, context },
				policy,
				sources.map(({ artifact, text }) => ({ artifact, bytes: new TextEncoder().encode(text) })),
			);
		if (
			!equal(
				sources.map((source) => source.artifact.artifact),
				policy.task.inputs,
			) ||
			!work.evidence.some((source) => source.id === this.role.sourceId(candidate))
		)
			deny("unverified_inputs");
		const request: ReviewRequest = {
			contractVersion: "0.1.0",
			kind: "review-request",
			id: `review.${randomUUID()}`,
			revision: "r1",
			scope: policy.task.scope,
			taskRevision: policy.task.revision,
			productRef: work.artifact,
			requestedDecision: this.role.requestedDecision,
			reviewerPolicy: { id: policy.id, version: policy.revision },
			createdAt: this.now(),
		};
		validateContract(request);
		const expiresAt = new Date(
			Math.min(
				Date.parse(policy.expiresAt),
				Date.parse(context.retention.expiresAt),
				Date.parse(this.now()) + policy.grantTtlSeconds * 1000,
			),
		).toISOString();
		const packet: Packet = {
			...candidate,
			work,
			context,
			version: this.role.packetVersion,
			task: policy.task,
			requester: policy.requester,
			policyDigest: digest(policy),
			sources,
			action: {
				operation: this.role.operation,
				destination: policy.destination,
				arguments: this.role.payload(candidate),
			},
			request,
			expiresAt,
		};
		const bytes = reviewJson(packet);
		if (Buffer.byteLength(bytes) > policy.maxPacketBytes) deny("packet_limit");
		if (!(await this.options.contentGuard(bytes))) deny("unsafe_content");
		if (!equal(await this.policy(), policy)) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
		return this.transaction("prepare", () => {
			const namespace = this.namespace(policy);
			if (this.head(namespace) !== expectedHead) deny("revision_mismatch");
			if (Number(this.db.prepare("SELECT COUNT(*) AS count FROM reviews").get()?.count) >= policy.maxRecords)
				deny("store_limit");
			const identity = digest({ namespace, id: work.artifact.id, revision: work.artifact.revision });
			const known = this.db.prepare("SELECT digest FROM artifacts WHERE identity=?").get(identity);
			if (known && known.digest !== digest(work)) deny("immutable_revision");
			this.db.prepare("INSERT OR IGNORE INTO artifacts VALUES (?,?)").run(identity, digest(work));
			this.db
				.prepare("UPDATE reviews SET state='superseded', grant=NULL WHERE namespace=? AND state!='completed'")
				.run(namespace);
			const packetDigest = digest(packet);
			this.db
				.prepare(
					"INSERT INTO reviews(id,digest,namespace,packet,state,grant,decision,outcome,expires) VALUES (?,?,?,?,?,NULL,NULL,NULL,?)",
				)
				.run(request.id, packetDigest, namespace, bytes, "awaiting-review", expiresAt);
			this.db
				.prepare("INSERT INTO heads VALUES (?,?) ON CONFLICT(namespace) DO UPDATE SET digest=excluded.digest")
				.run(namespace, packetDigest);
			this.audit("prepare", "awaiting-review", who, request.id);
			return { reviewId: request.id };
		});
	}
	async inspect(reviewId: string, reviewer: ReviewPrincipal) {
		return this.guarded("inspect", reviewer, async () => {
			const policy = await this.policy();
			this.identity(reviewer, policy, true);
			const row = this.row(reviewId);
			const packet = await this.fresh(row, policy);
			this.transaction("inspect", () => {
				if (this.head(row.namespace) !== row.digest || expired(row.expires, this.now())) deny("revision_mismatch");
				this.audit("inspect", "allowed", reviewer, reviewId);
			});
			// A log can be decades old and still right. The reviewer should see its age without looking for it.
			const sourceAges = packet.work.evidence.map(({ id, asOf }) => ({
				id,
				asOf,
				days: Math.floor((Date.parse(this.now()) - Date.parse(asOf)) / 86_400_000),
			}));
			const decision = row.decision ? { decision: JSON.parse(row.decision) } : {};
			return { ...this.receipt(row), sourceAges, packet, ...decision };
		});
	}
	/** Give saved work to one other employee. Its reviewer does this, and never the employee. The sources stay here. */
	async share(reviewId: string, employeeId: string, reviewer: ReviewPrincipal) {
		return this.guarded("share", reviewer, async () => {
			const policy = await this.policy();
			this.identity(reviewer, policy, true);
			const row = this.row(reviewId);
			const { task, work, request } = await this.fresh(row, policy);
			if (row.state !== "completed" || !row.decision) deny("approval_required");
			if (!equal(await this.policy(), policy)) deny("revision_mismatch");
			const decision: ReviewDecision = JSON.parse(row.decision);
			const review = { status: "approved", decisionRefs: [{ id: decision.id, revision: decision.revision }] };
			this.transaction("share", () => {
				if (!equal(this.row(row.id), row)) deny("revision_mismatch");
				this.audit("share", "allowed", reviewer, reviewId);
			});
			const final = validateContract({ ...work, status: "final", review }) as WorkProduct;
			return {
				version: "0.1.0" as const,
				kind: "shared-work" as const,
				recipient: { customerId: task.scope.customerId, employeeId: id.parse(employeeId) },
				sharedAt: this.now(),
				approvedBy: this.policyApproval(row) ? ("policy" as const) : ("person" as const),
				task,
				work: final,
				workSha256: digest(final),
				request,
				decision,
			};
		});
	}
	private async qualify(row: Row, packet: Packet, policy: ReviewPolicy, signal?: AbortSignal) {
		if (!this.options.qualificationGuard) deny("qualification_required");
		const value = await this.options.qualificationGuard(
			{ packetDigest: row.digest, workProduct: packet.work, qualification: policy.qualification },
			signal,
		);
		const receipt = z
			.object({
				schemaVersion: z.literal("0.1.0"),
				kind: z.literal("qualification-decision"),
				status: z.literal("passed"),
				promotionAllowed: z.literal(true),
				qualification: z.enum(["fixture", "live"]),
				codeRevision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
				profileHash: z.string().regex(/^[a-f0-9]{64}$/),
				policyHash: z.string().regex(/^[a-f0-9]{64}$/),
				expiresAt: z.iso.datetime({ offset: true }),
				promotionBinding: z
					.object({
						packetDigest: z.string(),
						workHash: z.string(),
						scope: z.unknown(),
						taskRevision: z.string(),
						productRef: z.unknown(),
						reportHash: z.string().regex(/^[a-f0-9]{64}$/),
					})
					.strict(),
			})
			.passthrough()
			.safeParse(value);
		if (!receipt.success) deny("qualification_blocked");
		const result = receipt.data;
		if (
			result.qualification !== policy.qualification ||
			expired(result.expiresAt, this.now()) ||
			result.promotionBinding.packetDigest !== row.digest ||
			result.promotionBinding.workHash !== digest(packet.work) ||
			!equal(result.promotionBinding.scope, packet.task.scope) ||
			result.promotionBinding.taskRevision !== packet.task.revision ||
			!equal(result.promotionBinding.productRef, {
				id: packet.work.artifact.id,
				revision: packet.work.artifact.revision,
			})
		)
			deny("qualification_binding_mismatch");
		if (Buffer.byteLength(reviewJson(result)) > 65536 || !(await this.options.contentGuard(reviewJson(result))))
			deny("unsafe_content");
		return { hash: digest(result), expiresAt: new Date(result.expiresAt).toISOString() };
	}
	async decide(
		reviewId: string,
		packetDigest: string,
		choice: ReviewDecision["decision"],
		reason: string,
		reviewer: ReviewPrincipal,
		measurements: { humanReviewSeconds?: number; corrections?: number } = {},
	) {
		return this.guarded("decide", reviewer, async () => {
			this.identity(reviewer, await this.settings(), true);
			z.enum(["approve", "reject", "request_changes"]).parse(choice);
			z.string().min(1).max(2048).parse(reason);
			const measured = reviewMeasurements.parse(measurements);
			const row = this.row(reviewId);
			if (row.digest !== packetDigest || !(row.state === "awaiting-review" || this.policyApproval(row)))
				deny("revision_mismatch");
			if (!(await this.options.contentGuard(reason))) deny("unsafe_content");
			const details = { choice, reason, approverId: reviewer.subjectId, measured };
			// A person may undo a policy's approval, or confirm a finished one, at any later time.
			if (this.policyApproval(row) && (choice !== "approve" || row.state === "completed"))
				return this.reconsider(row, reviewer, details);
			return this.decideWaiting(row, reviewer, details);
		});
	}
	private async decideWaiting(row: Row, reviewer: ReviewPrincipal, details: Omit<DecisionDetails, "level">) {
		const policy = await this.policy();
		const packet = await this.fresh(row, policy);
		const approving = details.choice === "approve";
		if (approving) this.gates(packet, policy);
		const qualification = approving ? await this.qualify(row, packet, policy) : undefined;
		if (qualification) await this.fresh(row, policy);
		if (!equal(await this.policy(), policy)) deny("revision_mismatch");
		return this.transaction("decide", () => {
			this.stillOpen(row);
			this.record(row, packet, reviewer, { ...details, level: policy.qualification, qualification });
			return this.receipt(this.row(row.id));
		});
	}
	private async reconsider(row: Row, reviewer: ReviewPrincipal, details: Omit<DecisionDetails, "level">) {
		const { qualification: level } = await this.settings();
		const packet = this.packet(row);
		if (packet.task.scope.customerId !== reviewer.customerId || packet.task.scope.employeeId !== reviewer.employeeId)
			deny("authority_denied");
		return this.transaction("decide", () => {
			if (!equal(this.row(row.id), row)) deny("revision_mismatch");
			if (details.choice !== "approve") this.db.prepare("DELETE FROM findings WHERE review_id=?").run(row.id);
			this.record(row, packet, reviewer, { ...details, level });
			return this.receipt(this.row(row.id));
		});
	}
	private gates(packet: Packet, policy: ReviewPolicy) {
		const failed = policy.requiredGates.some((gate) =>
			gate === "no-blockers"
				? packet.work.blockers.length > 0 || packet.context.blockers.length > 0
				: gate === "evidence-present"
					? !packet.work.evidence.length
					: !packet.evaluations.length,
		);
		if (failed) deny("required_gate_failed");
	}
	private stillOpen(row: Row) {
		if (
			this.row(row.id).state !== row.state ||
			this.head(row.namespace) !== row.digest ||
			expired(row.expires, this.now())
		)
			deny("revision_mismatch");
	}
	/** Write one decision, its audit entry and its event. Runs inside the caller's transaction. */
	private record(row: Row, packet: Packet, who: ReviewPrincipal, details: DecisionDetails) {
		const { choice, reason, approverId, qualification, autonomy } = details;
		const decision: ReviewDecision = {
			contractVersion: "0.1.0",
			kind: "review-decision",
			id: `decision.${randomUUID()}`,
			revision: "r1",
			scope: packet.task.scope,
			taskRevision: packet.task.revision,
			requestRef: { id: packet.request.id, revision: packet.request.revision },
			productRef: packet.work.artifact,
			decision: choice,
			reviewer: { principalId: approverId, authorityPolicy: packet.request.reviewerPolicy },
			reason,
			decidedAt: this.now(),
			auditRef: { id: `audit.${randomUUID()}`, revision: "r1" },
		};
		validateContract(decision);
		const { state } = DECIDED[choice];
		if (choice === "approve" && row.state === "completed")
			// The save already happened. A person's agreement changes who approved it, and nothing else.
			this.db.prepare("UPDATE reviews SET decision=? WHERE id=?").run(reviewJson(decision), row.id);
		else
			this.db
				.prepare("UPDATE reviews SET state=?,grant=?,decision=?,qualification_hash=?,outcome=NULL,expires=? WHERE id=?")
				.run(
					state,
					choice === "approve" ? `grant.${randomUUID()}` : null,
					reviewJson(decision),
					qualification?.hash ?? null,
					qualification && Date.parse(qualification.expiresAt) < Date.parse(row.expires)
						? qualification.expiresAt
						: new Date(row.expires).toISOString(),
					row.id,
				);
		this.audit("decide", state, who, row.id, autonomy ? { approver: approverId } : {});
		if (
			Number(this.db.prepare("SELECT COUNT(*) AS count FROM audit").get()?.count) >=
			(this.options.maxAuditRecords ?? 100000)
		)
			deny("audit_capacity");
		const event = this.decisionEvent(row, packet, decision, details);
		this.db.prepare("INSERT INTO audit VALUES (?,?)").run(decision.auditRef.id, reviewJson(event));
	}
	private decisionEvent(row: Row, packet: Packet, decision: ReviewDecision, details: DecisionDetails) {
		const { autonomy, measured } = details;
		return redactEvent({
			schemaVersion: "0.1.0",
			kind: "employee-event",
			eventId: decision.auditRef.id,
			streamId: row.id,
			eventType: "review",
			status: DECIDED[decision.decision].event,
			observedAt: decision.decidedAt,
			producer: { id: `${this.role.id}-review`, version: "0.1.0" },
			sequence: 1,
			context: {
				runId: row.id,
				traceId: digest(row.id).slice(0, 32),
				scope: packet.task.scope,
				taskRevision: packet.task.revision,
				qualification: details.level,
			},
			refs: [
				{
					kind: "review",
					id: packet.request.id,
					revision: packet.request.revision,
					sha256: digest(packet.request),
				},
				{ kind: "review", id: decision.id, revision: decision.revision, sha256: digest(decision) },
				// Everyone who counts approvals can tell a policy's from a person's.
				...(autonomy
					? [
							{
								kind: "profile" as const,
								id: `autonomy.${autonomy.id}`,
								revision: autonomy.revision,
								sha256: digest(autonomy),
							},
						]
					: []),
			],
			measurements: {
				...measured,
				reworkCount:
					Number(this.db.prepare("SELECT COUNT(*) AS count FROM reviews WHERE namespace=?").get(row.namespace)?.count) -
					1,
			},
		});
	}
	async status(reviewId: string | undefined, who: ReviewPrincipal) {
		return this.guarded("status", who, async () => {
			const policy = await this.policy();
			this.identity(who, policy, false);
			const currentId =
				reviewId ??
				this.db
					.prepare("SELECT id FROM reviews WHERE namespace=? AND digest=?")
					.get(this.namespace(policy), this.head(this.namespace(policy)))?.id;
			if (typeof currentId !== "string") deny("review_unavailable");
			const row = this.row(currentId);
			if (row.namespace !== this.namespace(policy)) deny("authority_denied");
			await this.fresh(row, policy);
			this.transaction("status", () => {
				if (this.head(row.namespace) !== row.digest || expired(row.expires, this.now())) deny("revision_mismatch");
				this.audit("status", row.state, who, row.id);
			});
			// Its evidence may have been completed since the work was submitted.
			return this.tryPolicy(row, who);
		});
	}
	async execute(input: unknown, who: ReviewPrincipal, signal?: AbortSignal) {
		return this.guarded(this.role.operation, who, async () => {
			if (signal?.aborted) deny("cancelled");
			const request = reviewExecutionSchema.parse(input);
			const policy = await this.policy();
			this.identity(who, policy, false);
			const row = this.row(request.reviewId);
			const packet = await this.fresh(row, policy, signal);
			if (
				row.digest !== request.packetDigest ||
				row.grant !== request.grantId ||
				!["approved", "completed"].includes(row.state) ||
				!row.decision
			)
				deny("approval_required");
			const decision: ReviewDecision = JSON.parse(row.decision);
			const byPolicy = this.policyApproval(row);
			if (decision.decision !== "approve" || !(byPolicy || policy.reviewerIds.includes(decision.reviewer.principalId)))
				deny("authority_denied");
			const qualification = await this.qualify(row, packet, policy, signal);
			if (qualification.hash !== row.qualification_hash) deny("qualification_changed");
			await this.fresh(row, policy, signal);
			if (byPolicy && row.state === "approved") await this.stillAllowed(row, packet, policy, who, byPolicy);
			return this.transaction("execute", () => {
				if (signal?.aborted) deny("cancelled");
				const current = this.row(row.id);
				if (
					current.digest !== this.head(row.namespace) ||
					current.grant !== request.grantId ||
					!["approved", "completed"].includes(current.state) ||
					expired(current.expires, this.now())
				)
					deny("revision_mismatch");
				if (current.outcome) return JSON.parse(current.outcome) as { findingId: string; stored: boolean; uri: string };
				const result = { findingId: `finding.${row.id}`, stored: true, uri: `urn:${this.role.id}:${row.id}` };
				this.audit(this.role.operation, "prepared", who, row.id);
				this.db.prepare("INSERT INTO findings VALUES (?,?,?)").run(
					result.findingId,
					row.id,
					reviewJson({
						[this.role.payloadKey]: packet.action.arguments,
						work: packet.work,
						request: packet.request,
						decision,
						packetDigest: row.digest,
						savedAt: this.now(),
					}),
				);
				this.db.prepare("UPDATE reviews SET state='completed',outcome=? WHERE id=?").run(reviewJson(result), row.id);
				this.audit(this.role.operation, "completed", who, row.id);
				return result;
			});
		});
	}
	// Approval by an owner's policy (ADR 0005) -------------------------------------------------

	private async owner(who: ReviewPrincipal) {
		const policy = await this.settings();
		const principal = principalSchema.parse(who);
		if (
			!this.options.autonomy ||
			!(await this.options.autonomy.ownerIds()).includes(principal.subjectId) ||
			principal.subjectId === policy.requester.subjectId ||
			principal.customerId !== policy.task.scope.customerId ||
			principal.employeeId !== policy.task.scope.employeeId ||
			!principal.scopes.includes(this.role.humanScope)
		)
			deny("authority_denied");
		return policy;
	}
	/** Replace the owner's policies. They cover work that is submitted from now on. */
	async setAutonomy(value: unknown, owner: ReviewPrincipal) {
		return this.guarded("set-autonomy", owner, async () => {
			const { task } = await this.owner(owner);
			let settings: AutonomySettings;
			try {
				settings = validateAutonomySettings(value);
			} catch {
				return deny("invalid_policy");
			}
			for (const { scope, operation, mode } of settings.policies) {
				if (
					scope.customerId !== task.scope.customerId ||
					scope.employeeId !== task.scope.employeeId ||
					operation !== this.role.operation
				)
					deny("invalid_policy");
				if (mode !== "human_review" && this.role.consequence !== "private-record") deny("human_only_action");
			}
			return this.transaction("set-autonomy", () => {
				const before = this.autonomySettings();
				this.db
					.prepare("INSERT INTO autonomy(body,set_by,set_at) VALUES (?,?,?)")
					.run(reviewJson(settings), owner.subjectId, this.now());
				this.audit("set-autonomy", "changed", owner, undefined, {
					settingsDigest: digest(settings),
					previousDigest: before ? digest(before.settings) : null,
				});
				return { policies: settings.policies.map(({ id, revision, mode }) => ({ id, revision, mode })) };
			});
		});
	}
	private autonomySettings(): { settings: AutonomySettings; since: string } | undefined {
		const row = this.db.prepare("SELECT body,set_at FROM autonomy ORDER BY number DESC LIMIT 1").get();
		return row
			? { settings: validateAutonomySettings(JSON.parse(row.body as string)), since: row.set_at as string }
			: undefined;
	}
	/** Approvals of the last day, including those that a person undid since. */
	private approvedToday(policyId: string): number {
		const since = new Date(Date.parse(this.now()) - 86_400_000).toISOString();
		return Number(
			this.db
				.prepare(
					"SELECT COUNT(*) AS count FROM audit, json_each(audit.body,'$.refs') AS ref WHERE json_extract(ref.value,'$.id')=? AND json_extract(audit.body,'$.observedAt')>?",
				)
				.get(`autonomy.${policyId}`, since)?.count,
		);
	}
	/** The rules, on facts that this backend holds. Nothing here waits after the switch is read. */
	private async allowedBy(row: Row, packet: Packet, policy: ReviewPolicy): Promise<AutonomyPolicy> {
		const stop = validateAutonomyStop(await this.options.autonomy?.stop());
		const current = this.autonomySettings();
		if (!current) return deny("no_policy");
		const { settings, since } = current;
		const facts = {
			scope: packet.task.scope,
			capabilities: packet.task.requiredCapabilities,
			operation: this.role.operation,
			consequence: this.role.consequence,
			qualification: policy.qualification,
			submittedAt: packet.request.createdAt,
			settingsSince: since,
			now: this.now(),
			openBlockers: packet.work.blockers.length + packet.context.blockers.length,
			evidenceAsOf: packet.work.evidence.map(({ asOf }) => asOf),
			action: packet.action.arguments,
			approvedToday: 0,
		};
		const found = decideAutonomy(settings, stop, facts);
		const decision = found.policy
			? decideAutonomy(settings, stop, { ...facts, approvedToday: this.approvedToday(found.policy.id) })
			: found;
		if (!decision.policy) return deny(decision.reasons.join(","));
		if (this.role.asksPerson?.(packet.action.arguments)) return deny("open_questions");
		this.stillOpen(row);
		return decision.policy;
	}
	private async scorecardPasses(packet: Packet, wanted: { id: string; revision: string }, signal?: AbortSignal) {
		if (!this.options.autonomy?.scorecard) return deny("scorecard_unavailable");
		const { id, revision } = packet.context;
		const answer = scorecardAnswer.safeParse(
			await this.options.autonomy.scorecard({ contextRef: { id, revision } }, signal),
		);
		if (!answer.success || !equal(answer.data.policy, wanted)) return deny("scorecard_unavailable");
		if (answer.data.status !== "passed") deny(`scorecard_${answer.data.status}`);
	}
	/** Approve waiting work if a policy covers it. Any doubt leaves it for a person, and says why. */
	private async tryPolicy(row: Row, who: ReviewPrincipal, signal?: AbortSignal) {
		if (!this.options.autonomy || row.state !== "awaiting-review") return this.receipt(row);
		try {
			const policy = await this.policy();
			const packet = await this.fresh(row, policy, signal);
			const { conditions, mode, id, revision } = await this.allowedBy(row, packet, policy);
			this.gates(packet, policy);
			const qualification = await this.qualify(row, packet, policy, signal);
			if (conditions.scorecard) await this.scorecardPasses(packet, conditions.scorecard, signal);
			await this.fresh(row, policy, signal);
			if (mode === "auto_approve_and_notify") {
				if (!this.options.autonomy.notify) deny("notification_unavailable");
				await this.options.autonomy.notify({ reviewId: row.id, policy: { id, revision } });
			}
			const autonomy = await this.allowedBy(row, packet, policy);
			if (autonomy.id !== id || autonomy.revision !== revision) deny("revision_mismatch");
			return this.transaction("decide", () => {
				if (this.approvedToday(id) >= autonomy.conditions.maxPerDay) deny("daily_limit");
				this.record(row, packet, who, {
					choice: "approve",
					reason: `Approved by the owner's policy ${id}, revision ${revision}. No person has reviewed it yet.`,
					approverId: policyApprover(autonomy),
					measured: {},
					level: policy.qualification,
					qualification,
					autonomy,
				});
				return this.receipt(this.row(row.id));
			});
		} catch (error) {
			const reason = error instanceof ReviewError ? error.code : "verification_unavailable";
			this.transaction("autonomy", () => this.audit("autonomy", "human-review", who, row.id, { reason }));
			return { ...this.receipt(this.row(row.id)), waitsForPerson: reason.split(",") };
		}
	}
	/** A policy's approval has to hold until the save. Otherwise the work waits for a person again. */
	private async stillAllowed(
		row: Row,
		packet: Packet,
		policy: ReviewPolicy,
		who: ReviewPrincipal,
		approval: { id: string; revision: string },
	) {
		let reason = "policy_changed";
		try {
			const { id, revision } = await this.allowedBy(row, packet, policy);
			if (id === approval.id && revision === approval.revision) return;
		} catch (error) {
			reason = error instanceof ReviewError ? error.code : "verification_unavailable";
		}
		this.transaction("autonomy", () => {
			this.db
				.prepare(
					"UPDATE reviews SET state='awaiting-review',grant=NULL,decision=NULL,qualification_hash=NULL WHERE id=?",
				)
				.run(row.id);
			this.audit("autonomy", "withdrawn", who, row.id, { reason });
		});
		deny("approval_required");
	}
	/** Work that a policy approved and no person has looked at yet. */
	async reviewLater(reviewer: ReviewPrincipal) {
		return this.guarded("review-later", reviewer, async () => {
			const policy = await this.settings();
			this.identity(reviewer, policy, true);
			const { customerId, employeeId } = reviewer;
			return this.transaction("review-later", () => {
				this.audit("review-later", "allowed", reviewer);
				const rows = this.db.prepare("SELECT * FROM reviews WHERE packet IS NOT NULL ORDER BY rowid").all();
				return (rows as unknown as Row[])
					.filter((row) => this.policyApproval(row))
					.filter((row) => {
						const { scope } = this.packet(row).task;
						return scope.customerId === customerId && scope.employeeId === employeeId;
					})
					.map((row) => this.receipt(row));
			});
		});
	}
	async purgeExpired(reviewer: ReviewPrincipal) {
		return this.guarded("purge", reviewer, async () => {
			const policy = await this.settings();
			this.identity(reviewer, policy, true);
			const count = this.transaction("purge", () => {
				const rows = this.db
					.prepare("SELECT id FROM reviews WHERE namespace=? AND expires<=? AND packet IS NOT NULL")
					.all(this.namespace(policy), this.now());
				for (const row of rows) {
					this.db.prepare("DELETE FROM findings WHERE review_id=?").run(row.id!);
					this.db
						.prepare("UPDATE reviews SET packet=NULL,decision=NULL,grant=NULL,state='expired' WHERE id=?")
						.run(row.id!);
				}
				this.audit("purge", "completed", reviewer);
				return rows.length;
			});
			this.db.exec("VACUUM");
			return count;
		});
	}
	/**
	 * What happened to every review of this task, for scorecards. It holds identities, times and
	 * the reviewer's measurements, and no work, reason or source. Decisions come from the audit
	 * events, so they outlive the packets that `purgeExpired` erases.
	 */
	async outcomes(reviewer: ReviewPrincipal) {
		return this.guarded("outcomes", reviewer, async () => {
			const policy = await this.settings();
			this.identity(reviewer, policy, true);
			return this.transaction("outcomes", () => {
				this.audit("outcomes", "allowed", reviewer);
				const rows = this.db
					.prepare("SELECT * FROM reviews WHERE namespace=? ORDER BY rowid")
					.all(this.namespace(policy)) as unknown as Row[];
				return {
					version: "0.1.0" as const,
					kind: "review-outcomes" as const,
					scope: policy.task.scope,
					reviews: rows.map((row) => this.outcome(row)),
				};
			});
		});
	}
	private outcome(row: Row) {
		const packet = row.packet ? this.packet(row) : undefined;
		const events = this.db
			.prepare(
				"SELECT body FROM audit WHERE json_extract(body,'$.eventType')='review' AND json_extract(body,'$.streamId')=? ORDER BY rowid DESC",
			)
			.all(row.id)
			.map(({ body }) => JSON.parse(body as string) as EmployeeEvent);
		const byPolicy = (event: EmployeeEvent) => event.refs.some(({ id }) => id.startsWith("autonomy."));
		// A person's decision is what counts, even if a policy decided first.
		const decided = events.find((item) => !byPolicy(item)) ?? events[0];
		// A policy's approval that was taken back leaves the work undecided.
		const event = row.state === "awaiting-review" ? undefined : decided;
		const ref = (record?: { id: string; revision: string }) =>
			record ? { id: record.id, revision: record.revision } : null;
		return {
			reviewId: row.id,
			state: row.state,
			expiresAt: row.expires,
			requestedAt: packet?.request.createdAt ?? null,
			workRef: ref(packet?.work.artifact),
			contextRef: ref(packet?.context),
			decision: event
				? {
						status: event.status,
						approver: byPolicy(event) ? ("policy" as const) : ("person" as const),
						decidedAt: event.observedAt,
						measurements: event.measurements ?? {},
					}
				: null,
		};
	}
	findingCount() {
		this.storage();
		return Number(this.db.prepare("SELECT COUNT(*) AS count FROM findings").get()?.count);
	}
	auditRecords(limit = 1000, afterRow = 0): Record<string, unknown>[] {
		this.storage();
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000 || !Number.isSafeInteger(afterRow) || afterRow < 0)
			deny("invalid_limit");
		return this.db
			.prepare("SELECT body FROM audit WHERE rowid>? ORDER BY rowid LIMIT ?")
			.all(afterRow, limit)
			.map((row) => JSON.parse(row.body as string));
	}
}
