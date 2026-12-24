import { createHash } from "node:crypto";
import path from "node:path";
import {
	type ConnectorRuntime,
	createConnectorRuntime,
	jsonFormat,
	operatorFileTransport,
	type SourcePrincipal,
} from "@shaleyeah/connectors";
import {
	type AnyConnectorConfiguration,
	type TaskAssignment,
	validateConnectorConfiguration,
	validateContract,
} from "@shaleyeah/contracts";
import {
	autonomyConfigSchema,
	bindMCPEvents,
	createAutonomyOptions,
	createQualificationGuard,
	localBindingFields,
	openLocalRecords,
	readPrivateJson,
	reviewJson,
	sourceAccessEvents,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { forecastRefSchema, MAX_OBSERVATION_AGE_SECONDS, ProductionForecastService } from "./forecast-service.js";
import { ProductionForecastError } from "./production-error.js";
import { ProductionForecastWorkflow, parseForecastReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		historySourceRef: forecastRefSchema,
		basisSourceRef: forecastRefSchema,
		assumptionsSourceRef: forecastRefSchema,
		maxObservationAgeSeconds: z.number().int().min(1).max(MAX_OBSERVATION_AGE_SECONDS),
		review: localBindingFields.review.unwrap().extend({ autonomy: autonomyConfigSchema.optional() }).optional(),
	})
	.strict();

type Settings = z.infer<typeof schema>;
interface Binding extends Settings {
	task: TaskAssignment;
	connectorConfiguration: AnyConnectorConfiguration;
}

async function readBinding(file: string): Promise<Binding> {
	const settings = schema.parse(await readPrivateJson(file, 8_000_000));
	const task = validateContract(settings.task);
	if (task.kind !== "task-assignment") throw new ProductionForecastError("task_required");
	return { ...settings, task, connectorConfiguration: validateConnectorConfiguration(settings.connectorConfiguration) };
}

/** The files behind the review. Who owns the approval policies may change, as the policy itself may. */
function reviewFiles(review: Settings["review"]) {
	if (!review) return null;
	const { qualificationConfigFile = null, autonomy } = review;
	const { stopFile = null, scorecardConfigFile = null, notifyFile = null } = autonomy ?? {};
	return { qualificationConfigFile, stopFile, scorecardConfigFile, notifyFile };
}

/** What may not change while the server runs. Grants, selected revisions and the review policy may,
 * and are therefore read again for every use. */
function fixedSettings(binding: Binding) {
	const { grant: _grant, ...connector } = binding.connectorConfiguration;
	const { directory, auditFile, correlation, qualification, task, localOperator, sensitiveFiles } = binding;
	const { maxObservationAgeSeconds, maxSourceAgeSeconds, review } = binding;
	return reviewJson({
		...{ directory, auditFile, correlation, qualification, task, localOperator, sensitiveFiles, connector },
		...{ maxObservationAgeSeconds, maxSourceAgeSeconds },
		review: reviewFiles(review),
	});
}

function checkConfiguration(file: string, binding: Binding): void {
	const { directory, auditFile, sensitiveFiles, review, task, connectorConfiguration: connector } = binding;
	const reviewed = Object.values(reviewFiles(review) ?? {}).filter((name) => name !== null);
	const files = [file, directory, auditFile, ...sensitiveFiles, ...reviewed];
	const valid =
		files.every(path.isAbsolute) &&
		path.dirname(auditFile) === directory &&
		reviewJson(connector.scope) === reviewJson(task.scope) &&
		connector.taskRevision === task.revision &&
		connector.sources.length === 3 &&
		connector.sources.every((source) => source.format === "json");
	if (!valid) throw new ProductionForecastError("configuration");
}

function checkAuthority(binding: Binding, now: Date): void {
	const { localOperator, review, task, qualification } = binding;
	const { grant } = binding.connectorConfiguration;
	if (process.getuid?.() !== localOperator.uid || grant.subjectId !== localOperator.subjectId)
		throw new ProductionForecastError("access_denied");
	if (grant.revoked || Date.parse(grant.expiresAt) <= now.getTime())
		throw new ProductionForecastError("authority_denied");
	if (!review) return;
	const policy = parseForecastReviewPolicy(review.policy);
	if (
		reviewJson(policy.task) !== reviewJson(task) ||
		policy.qualification !== qualification ||
		policy.requester.subjectId !== localOperator.subjectId
	)
		throw new ProductionForecastError("configuration");
}

/** The connector runtime decides access to the bytes. This adds what is particular to the role: who
 * runs it here, its own scope, and whether a source may be used in work that leaves the server. */
function forecastSources(current: () => Promise<Binding>, sources: ConnectorRuntime) {
	const permit = async (who: SourcePrincipal, operation: "read" | "export") => {
		const { localOperator, sourceOperations } = await current();
		if (who.subjectId !== localOperator.subjectId || !sourceOperations.includes(operation))
			throw new ProductionForecastError("source_use_denied");
		if (!who.scopes.includes("reservoir:read")) throw new ProductionForecastError("access_denied");
	};
	return async (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => {
		await permit(who, operation);
		const { artifact, bytes } = await sources.fetch(sources.request(reference.id), who, signal);
		if (artifact.format !== "json") throw new ProductionForecastError("source_unavailable");
		if (artifact.artifact.revision !== reference.revision) throw new ProductionForecastError("revision_mismatch");
		await permit(who, operation);
		return { artifact, bytes };
	};
}

/** Private local exports attest upstream source rights. Hosted operators inject their own current authorities. */
export async function loadForecastBinding(file: string, options: { clock?: () => Date } = {}) {
	const initial = await readBinding(file),
		{ task, connectorConfiguration } = initial;
	checkConfiguration(file, initial);
	const fixed = fixedSettings(initial);
	const owner = { customerId: task.scope.customerId, employeeId: task.scope.employeeId };
	const current = async () => {
		const binding = await readBinding(file);
		if (fixedSettings(binding) !== fixed) throw new ProductionForecastError("configuration_changed");
		checkAuthority(binding, options.clock?.() ?? new Date());
		return binding;
	};
	await current();
	const { emitter, contentGuard } = await openLocalRecords({
		directory: initial.directory,
		auditFile: initial.auditFile,
		producer: { id: "curve-smith", version: "0.1.0" },
		context: {
			scope: task.scope,
			taskRevision: task.revision,
			...initial.correlation,
			qualification: initial.qualification,
		},
		sensitiveFiles: async () => (await current()).sensitiveFiles,
		clock: options.clock,
	});
	const sources = createConnectorRuntime(connectorConfiguration, {
		transports: [operatorFileTransport],
		formats: [jsonFormat],
		currentGrant: async () => (await current()).connectorConfiguration.grant,
		audit: sourceAccessEvents(emitter, connectorConfiguration.sources),
		clock: options.clock,
	});
	const service = new ProductionForecastService({
		current: async () => {
			const value = await current();
			return {
				task: value.task,
				historySourceRef: value.historySourceRef,
				basisSourceRef: value.basisSourceRef,
				assumptionsSourceRef: value.assumptionsSourceRef,
				authorityRevision: createHash("sha256")
					.update(reviewJson({ grant: value.connectorConfiguration.grant, sourceOperations: value.sourceOperations }))
					.digest("hex"),
			};
		},
		fetchSource: forecastSources(current, sources),
		contentGuard,
		maxObservationAgeSeconds: initial.maxObservationAgeSeconds,
		maxSourceAgeSeconds: initial.maxSourceAgeSeconds,
		clock: options.clock,
	});
	let workflow: ProductionForecastWorkflow | undefined;
	try {
		if (initial.review)
			workflow = new ProductionForecastWorkflow(path.join(initial.directory, "review"), {
				service,
				autonomy: createAutonomyOptions(
					initial.review.autonomy,
					async () => (await current()).review?.autonomy?.ownerIds ?? [],
				),
				currentPolicy: async () => (await current()).review!.policy,
				contentGuard,
				clock: options.clock,
				qualificationGuard: initial.review.qualificationConfigFile
					? createQualificationGuard(initial.review.qualificationConfigFile)
					: undefined,
			});
		return {
			service,
			reviewWorkflow: workflow,
			localPrincipal: initial.review
				? parseForecastReviewPolicy(initial.review.policy).requester
				: {
						subjectId: initial.localOperator.subjectId,
						...owner,
						scopes: ["reservoir:read", "source:read"],
					},
			reviewer: initial.review
				? async () => {
						const review = (await current()).review!,
							policy = parseForecastReviewPolicy(review.policy);
						if (
							!process.getuid ||
							process.getuid() !== review.localReviewer.uid ||
							!policy.reviewerIds.includes(review.localReviewer.subjectId)
						)
							throw new ProductionForecastError("authority_denied");
						return { subjectId: review.localReviewer.subjectId, ...owner, scopes: ["reservoir:human-review"] };
					}
				: undefined,
			events: bindMCPEvents(emitter),
			dataPath: initial.directory,
			close: () => workflow?.close(),
		};
	} catch (error) {
		workflow?.close();
		throw error;
	}
}
