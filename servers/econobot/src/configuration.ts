import { createHash } from "node:crypto";
import path from "node:path";
import { createConnectorRuntime, operatorFileTransport, standardFormats, staticKeyAuth } from "@shaleyeah/connectors";
import { validateConnectorConfiguration, validateContract } from "@shaleyeah/contracts";
import {
	bindMCPEvents,
	createQualificationGuard,
	localBindingFields,
	openLocalRecords,
	readPrivateJson,
	reviewJson,
	sourceAccessEvents,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { EconomicScenarioWorkflow, parseEconomicReviewPolicy } from "./review-workflow.js";
import {
	EconomicScenarioError,
	EconomicScenarioService,
	economicRefSchema,
	scenarioDefinitionSchema,
} from "./scenario-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.1.0"),
		cashFlowSourceRef: economicRefSchema,
		scenarios: z.array(scenarioDefinitionSchema).min(1).max(100),
		maxPriceAgeSeconds: z.number().int().min(1).max(31536000),
	})
	.strict();

/** Private local exports attest upstream source rights. Hosted operators inject their own current authorities. */
export async function loadEconomicBinding(file: string, options: { clock?: () => Date } = {}) {
	const read = async () => schema.parse(await readPrivateJson(file, 8_000_000));
	const initial = await read(),
		task = validateContract(initial.task);
	if (task.kind !== "task-assignment") throw new EconomicScenarioError("task_required");
	const initialConnector = validateConnectorConfiguration(initial.connectorConfiguration);
	const owner = { customerId: task.scope.customerId, employeeId: task.scope.employeeId };
	if (
		!path.isAbsolute(file) ||
		![
			initial.directory,
			initial.auditFile,
			...initial.sensitiveFiles,
			...(initial.review?.qualificationConfigFile ? [initial.review.qualificationConfigFile] : []),
		].every(path.isAbsolute) ||
		path.dirname(initial.auditFile) !== initial.directory
	)
		throw new EconomicScenarioError("configuration");
	if (
		reviewJson(initialConnector.scope) !== reviewJson(task.scope) ||
		initialConnector.taskRevision !== task.revision ||
		initialConnector.grant.subjectId !== initial.localOperator.subjectId
	)
		throw new EconomicScenarioError("configuration");
	const stableConnector = (value: typeof initialConnector) => {
		const { grant: _grant, ...binding } = value;
		return binding;
	};
	const current = async () => {
		const value = await read(),
			activeTask = validateContract(value.task),
			connector = validateConnectorConfiguration(value.connectorConfiguration);
		if (
			activeTask.kind !== "task-assignment" ||
			reviewJson(activeTask) !== reviewJson(task) ||
			value.directory !== initial.directory ||
			value.auditFile !== initial.auditFile ||
			value.qualification !== initial.qualification ||
			value.maxPriceAgeSeconds !== initial.maxPriceAgeSeconds ||
			value.maxSourceAgeSeconds !== initial.maxSourceAgeSeconds ||
			reviewJson(value.correlation) !== reviewJson(initial.correlation) ||
			reviewJson(value.localOperator) !== reviewJson(initial.localOperator) ||
			reviewJson(stableConnector(connector)) !== reviewJson(stableConnector(initialConnector)) ||
			Boolean(value.review) !== Boolean(initial.review) ||
			value.review?.qualificationConfigFile !== initial.review?.qualificationConfigFile
		)
			throw new EconomicScenarioError("configuration_changed");
		if (
			!process.getuid ||
			process.getuid() !== value.localOperator.uid ||
			connector.grant.subjectId !== value.localOperator.subjectId
		)
			throw new EconomicScenarioError("access_denied");
		if (connector.grant.revoked || Date.parse(connector.grant.expiresAt) <= (options.clock?.() ?? new Date()).getTime())
			throw new EconomicScenarioError("authority_denied");
		if (value.review) {
			const policy = parseEconomicReviewPolicy(value.review.policy);
			if (
				reviewJson(policy.task) !== reviewJson(task) ||
				policy.qualification !== value.qualification ||
				policy.requester.subjectId !== value.localOperator.subjectId
			)
				throw new EconomicScenarioError("configuration");
		}
		return { ...value, task: activeTask, connectorConfiguration: connector };
	};
	await current();
	const { emitter, contentGuard } = await openLocalRecords({
		directory: initial.directory,
		auditFile: initial.auditFile,
		producer: { id: "econobot", version: "0.1.0" },
		context: {
			scope: task.scope,
			taskRevision: task.revision,
			...initial.correlation,
			qualification: initial.qualification,
		},
		sensitiveFiles: async () => (await current()).sensitiveFiles,
		clock: options.clock,
	});
	const sources = createConnectorRuntime(initialConnector, {
		transports: [operatorFileTransport],
		authProviders: [staticKeyAuth],
		formats: standardFormats,
		currentGrant: async () => (await current()).connectorConfiguration.grant,
		clock: options.clock,
		audit: sourceAccessEvents(emitter, initialConnector.sources),
	});
	const service = new EconomicScenarioService({
		current: async () => {
			const value = await current();
			return {
				task: value.task,
				cashFlowSourceRef: value.cashFlowSourceRef,
				scenarios: value.scenarios,
				authorityRevision: createHash("sha256")
					.update(reviewJson({ grant: value.connectorConfiguration.grant, sourceOperations: value.sourceOperations }))
					.digest("hex"),
			};
		},
		fetchSource: async (reference, who, operation, signal) => {
			const value = await current();
			if (
				who.subjectId !== value.localOperator.subjectId ||
				who.customerId !== owner.customerId ||
				who.employeeId !== owner.employeeId ||
				!value.sourceOperations.includes(operation)
			)
				throw new EconomicScenarioError("source_use_denied");
			const request = sources.request(reference.id);
			const result = await sources.fetch(request, who, signal);
			if (result.artifact.artifact.revision !== reference.revision)
				throw new EconomicScenarioError("revision_mismatch");
			if (!(await current()).sourceOperations.includes(operation)) throw new EconomicScenarioError("source_use_denied");
			return result;
		},
		contentGuard,
		maxPriceAgeSeconds: initial.maxPriceAgeSeconds,
		maxSourceAgeSeconds: initial.maxSourceAgeSeconds,
		clock: options.clock,
	});
	let workflow: EconomicScenarioWorkflow | undefined;
	try {
		if (initial.review)
			workflow = new EconomicScenarioWorkflow(path.join(initial.directory, "review"), {
				service,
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
				? parseEconomicReviewPolicy(initial.review.policy).requester
				: {
						subjectId: initial.localOperator.subjectId,
						...owner,
						scopes: ["economics:read", ...initialConnector.manifest.requiredScopes],
					},
			reviewer: initial.review
				? async () => {
						const review = (await current()).review!,
							policy = parseEconomicReviewPolicy(review.policy);
						if (
							!process.getuid ||
							process.getuid() !== review.localReviewer.uid ||
							!policy.reviewerIds.includes(review.localReviewer.subjectId)
						)
							throw new EconomicScenarioError("authority_denied");
						return { subjectId: review.localReviewer.subjectId, ...owner, scopes: ["economics:human-review"] };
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
