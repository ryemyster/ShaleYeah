import { createHash } from "node:crypto";
import path from "node:path";
import {
	type AnyConnectorConfiguration,
	type TaskAssignment,
	validateConnectorConfiguration,
	validateContract,
} from "@shaleyeah/contracts";
import type { EmployeeEventContext, EventProducer } from "@shaleyeah/contracts/events";
import { z } from "zod";
import { autonomyConfigSchema, createAutonomyOptions } from "./autonomy-options.js";
import { type ReviewPolicy, reviewJson } from "./employee-review.js";
import { createJsonlSink, EventEmitter, sourceAccessEvents } from "./events.js";
import { bindMCPEvents } from "./mcp-events.js";
import type { MCPPrincipal } from "./mcp-http-access.js";
import { createFileModelCredentialResolver } from "./model-provider.js";
import { preparePrivateDirectory, readPrivateJson } from "./private-json.js";
import { createQualificationGuard } from "./qualification.js";
import { containsSecret } from "./secret-scan.js";

const file = z.string().min(1).max(4096);
/** An account of this machine that the operator enrolled, and who it is. */
const person = z.object({ uid: z.number().int().nonnegative(), subjectId: z.string().min(1).max(128) }).strict();

/** What the private configuration of every locally run server holds, whatever its role is. A server
 * adds its version, its sources and the limits of its own subject. */
export const localBindingFields = {
	sourceAuthority: z.literal("operator-attested-export"),
	qualification: z.enum(["fixture", "live"]),
	directory: file,
	auditFile: file,
	correlation: z.object({ runId: z.string().min(1).max(128), traceId: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
	task: z.unknown(),
	connectorConfiguration: z.unknown(),
	sourceOperations: z
		.array(z.enum(["read", "export"]))
		.min(1)
		.max(2),
	localOperator: person,
	sensitiveFiles: z.array(file).max(32),
	maxSourceAgeSeconds: z.number().int().min(1).max(31536000),
	review: z
		.object({
			policy: z.unknown(),
			localReviewer: person,
			qualificationConfigFile: file.optional(),
			autonomy: autonomyConfigSchema.optional(),
		})
		.strict()
		.optional(),
};

/** The files behind a review, which may not change while a server runs. Who owns the approval policies may
 * change, as the policy itself may. */
export function reviewFiles(review: z.infer<typeof localBindingFields.review>) {
	if (!review) return null;
	const { qualificationConfigFile = null, autonomy } = review;
	const { stopFile = null, scorecardConfigFile = null, notifyFile = null } = autonomy ?? {};
	return { qualificationConfigFile, stopFile, scorecardConfigFile, notifyFile };
}

/** What the review of a locally run server takes from its private configuration. `current` reads it again, so
 * that a changed policy or owner counts at once. */
export function localReviewOptions<Review extends NonNullable<z.infer<typeof localBindingFields.review>>>(
	{ autonomy, qualificationConfigFile }: Review,
	current: () => Promise<{ review?: Review }>,
) {
	return {
		autonomy: createAutonomyOptions(autonomy, async () => (await current()).review?.autonomy?.ownerIds ?? []),
		currentPolicy: async () => (await current()).review?.policy,
		qualificationGuard: qualificationConfigFile ? createQualificationGuard(qualificationConfigFile) : undefined,
	};
}

export interface LocalRecordOptions {
	directory: string;
	auditFile: string;
	producer: EventProducer;
	context: EmployeeEventContext;
	/** The files whose content may never appear in a record or a source. Asked again for every check. */
	sensitiveFiles: () => Promise<readonly string[]>;
	clock?: () => Date;
}

/** Open a server's private state folder and its audit file, and the check that keeps secrets out of
 * what it reads and returns. */
export async function openLocalRecords(options: LocalRecordOptions) {
	const { directory, auditFile, producer, context, sensitiveFiles, clock } = options;
	await preparePrivateDirectory(directory);
	const { customerId, employeeId } = context.scope;
	const owner = { customerId, employeeId };
	const resolve = createFileModelCredentialResolver(owner);
	const secrets = async () =>
		Promise.all((await sensitiveFiles()).map((name) => resolve(owner, `file:${name}`, "synthesis")));
	const emitter = new EventEmitter({
		context,
		producer,
		sink: createJsonlSink(auditFile),
		required: true,
		sensitiveValues: await secrets(),
		clock: clock && (() => clock().toISOString()),
	});
	const contentGuard = async (text: string) =>
		!/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text) &&
		(await secrets()).every((secret) => !containsSecret(text, secret));
	return { emitter, contentGuard };
}

/** `maxSourceAgeSeconds` is for servers that check the age of a source themselves. A server whose connector
 * already does, with its own limit for each kind of source, leaves the field out. */
type LocalSettings = Omit<z.infer<z.ZodObject<typeof localBindingFields>>, "maxSourceAgeSeconds">;
type LocalBinding<Settings extends LocalSettings> = Settings & {
	task: TaskAssignment;
	connectorConfiguration: AnyConnectorConfiguration;
};
type SourceUse = "read" | "export";

/** What a role adds to the local binding that every server shares. */
export interface LocalRole<Settings extends LocalSettings> {
	producer: EventProducer;
	/** `localBindingFields`, and the settings of the role's own subject. */
	settings: z.ZodType<Settings>;
	/** The role's own settings that may change while the server runs, such as which source is meant. They are
	 * read again for every use. Any other change stops the server until it is started again. */
	mayChange: readonly Exclude<keyof Settings, keyof LocalSettings>[];
	/** What the role needs of its sources, beyond what every connector configuration has to state. */
	accepts?: (connector: AnyConnectorConfiguration) => boolean;
	readScope: string;
	humanScope: string;
	parsePolicy: (value: unknown) => ReviewPolicy;
	refuse: (code: string) => Error;
}

/** The part of a connector runtime that a binding uses. */
interface LocalSources<Request, Fetched extends { artifact: { artifact: { revision: string } } }> {
	request: (id: string) => Request;
	fetch: (request: Request, who: MCPPrincipal, signal?: AbortSignal) => Promise<Fetched>;
}

type LocalReview = ReturnType<typeof localReviewOptions> & {
	contentGuard: (text: string) => Promise<boolean>;
	clock?: () => Date;
};

/** What may not change while the server runs. The grant, the review policy and what the role names may. */
function fixedSettings<Settings extends LocalSettings>(
	{ connectorConfiguration, review, sourceOperations: _operations, ...settings }: LocalBinding<Settings>,
	mayChange: readonly PropertyKey[],
) {
	const { grant: _grant, ...connector } = connectorConfiguration;
	const fixed = Object.entries(settings).filter(([name]) => !mayChange.includes(name));
	return reviewJson({ ...Object.fromEntries(fixed), connector, review: reviewFiles(review) });
}

function hasValidPlaces(file: string, binding: LocalBinding<LocalSettings>): boolean {
	const { directory, auditFile, sensitiveFiles, review, task, connectorConfiguration: connector } = binding;
	const reviewed = Object.values(reviewFiles(review) ?? {}).filter((name) => name !== null);
	return (
		[file, directory, auditFile, ...sensitiveFiles, ...reviewed].every((name) => path.isAbsolute(name)) &&
		path.dirname(auditFile) === directory &&
		reviewJson(connector.scope) === reviewJson(task.scope) &&
		connector.taskRevision === task.revision
	);
}

/** Why the current settings give nobody any access, or null if they do. */
function refusalOf(
	{ localOperator, review, task, qualification, connectorConfiguration: { grant } }: LocalBinding<LocalSettings>,
	parsePolicy: LocalRole<LocalSettings>["parsePolicy"],
	now: Date,
) {
	if (process.getuid?.() !== localOperator.uid || grant.subjectId !== localOperator.subjectId) return "access_denied";
	if (grant.revoked || Date.parse(grant.expiresAt) <= now.getTime()) return "authority_denied";
	if (!review) return null;
	const policy = parsePolicy(review.policy);
	const matches =
		reviewJson(policy.task) === reviewJson(task) &&
		policy.qualification === qualification &&
		policy.requester.subjectId === localOperator.subjectId;
	return matches ? null : "configuration";
}

/** Open the private configuration of a locally run server: its state folder, audit file, current rights and
 * people. The server connects its sources and its own service to what this returns.
 *
 * Private local exports attest upstream source rights. Hosted operators inject their own current authorities. */
export async function openLocalBinding<Settings extends LocalSettings>(
	file: string,
	role: LocalRole<Settings>,
	clock?: () => Date,
) {
	const { parsePolicy, refuse } = role;
	const read = async (): Promise<LocalBinding<Settings>> => {
		const settings = role.settings.parse(await readPrivateJson(file, 8_000_000));
		const task = validateContract(settings.task);
		if (task.kind !== "task-assignment") throw refuse("task_required");
		return {
			...settings,
			task,
			connectorConfiguration: validateConnectorConfiguration(settings.connectorConfiguration),
		};
	};
	const settings = await read();
	const { task, connectorConfiguration: connector, review } = settings;
	if (!hasValidPlaces(file, settings) || role.accepts?.(connector) === false) throw refuse("configuration");
	const fixed = fixedSettings(settings, role.mayChange);
	const current = async () => {
		const binding = await read();
		if (fixedSettings(binding, role.mayChange) !== fixed) throw refuse("configuration_changed");
		const refusal = refusalOf(binding, parsePolicy, clock?.() ?? new Date());
		if (refusal) throw refuse(refusal);
		return binding;
	};
	await current();
	const { emitter, contentGuard } = await openLocalRecords({
		directory: settings.directory,
		auditFile: settings.auditFile,
		producer: role.producer,
		context: {
			scope: task.scope,
			taskRevision: task.revision,
			...settings.correlation,
			qualification: settings.qualification,
		},
		sensitiveFiles: async () => (await current()).sensitiveFiles,
		clock,
	});
	const owner = { customerId: task.scope.customerId, employeeId: task.scope.employeeId };
	const permit = async (who: MCPPrincipal, use: SourceUse) => {
		const { localOperator, sourceOperations } = await current();
		if (who.subjectId !== localOperator.subjectId || !sourceOperations.includes(use)) throw refuse("source_use_denied");
		if (!who.scopes.includes(role.readScope)) throw refuse("access_denied");
	};
	const localReviewer = async (): Promise<MCPPrincipal> => {
		const { review } = await current();
		const { uid, subjectId } = review?.localReviewer ?? {};
		if (
			!review ||
			!subjectId ||
			process.getuid?.() !== uid ||
			!parsePolicy(review.policy).reviewerIds.includes(subjectId)
		)
			throw refuse("authority_denied");
		return { subjectId, ...owner, scopes: [role.humanScope] };
	};
	const localPrincipal = review
		? parsePolicy(review.policy).requester
		: {
				subjectId: settings.localOperator.subjectId,
				...owner,
				scopes: [role.readScope, ...connector.manifest.requiredScopes],
			};
	const sourceAccess = {
		currentGrant: async () => (await current()).connectorConfiguration.grant,
		audit: sourceAccessEvents(emitter, connector.sources),
		clock,
	};
	/** A new value whenever somebody's rights to the sources change. */
	const authorityRevision = ({ connectorConfiguration: { grant }, sourceOperations }: LocalBinding<Settings>) =>
		createHash("sha256").update(reviewJson({ grant, sourceOperations })).digest("hex");
	return {
		settings,
		current,
		contentGuard,
		authorityRevision,
		/** What a `TaskSourceService` asks for before every use: the task, the rights, and the settings that name its sources. */
		currentSources: (names: readonly (keyof Settings)[]) => async () => {
			const binding = await current();
			const named = Object.fromEntries(names.map((name) => [name, binding[name]]));
			return { task: binding.task, authorityRevision: authorityRevision(binding), ...named };
		},
		/** `connect` opens the connector runtime with the transports and formats of the server. The runtime decides
		 * access to the bytes. This adds who runs the server here, the role's own scope, and whether a source may be
		 * used in work that leaves the server. */
		fetchFrom<Request, Fetched extends { artifact: { artifact: { revision: string } } }>(
			connect: (connector: AnyConnectorConfiguration, access: typeof sourceAccess) => LocalSources<Request, Fetched>,
		) {
			const sources = connect(connector, sourceAccess);
			return async (
				reference: { id: string; revision: string },
				who: MCPPrincipal,
				use: SourceUse,
				signal?: AbortSignal,
			) => {
				await permit(who, use);
				const fetched = await sources.fetch(sources.request(reference.id), who, signal);
				if (fetched.artifact.artifact.revision !== reference.revision) throw refuse("revision_mismatch");
				await permit(who, use);
				return fetched;
			};
		},
		/** What the server runs with. `openReview` is called only when the configuration has a review. */
		serve<Service, Workflow extends { close: () => void }>(
			service: Service,
			openReview: (directory: string, options: LocalReview) => Workflow,
		) {
			const reviewWorkflow =
				review &&
				openReview(path.join(settings.directory, "review"), {
					...localReviewOptions(review, current),
					contentGuard,
					clock,
				});
			return {
				service,
				reviewWorkflow,
				localPrincipal,
				reviewer: review ? localReviewer : undefined,
				events: bindMCPEvents(emitter),
				dataPath: settings.directory,
				close: () => reviewWorkflow?.close(),
			};
		},
	};
}
