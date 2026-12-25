import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import {
	createFileModelCredentialResolver,
	createModelRuntime,
	exactRefSchema,
	type LocalRole,
	localBindingFields,
	type ModelRuntime,
	openLocalBinding,
	readPrivateReferenceModelConfig,
	reviewJson,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { MarketScenarioService, MarketServiceError, references } from "./market-service.js";
import { MarketReviewWorkflow, parseMarketReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		mandateSourceRef: exactRefSchema,
		seriesSourceRef: exactRefSchema,
		assumptionsSourceRef: exactRefSchema,
		modelConfigFile: z.string().min(1).max(4096).optional(),
	})
	.strict();
type Settings = z.infer<typeof schema>;

const role: LocalRole<Settings> = {
	producer: { id: "market", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) => sources.length === 3 && sources.every((source) => source.format === "json"),
	readScope: "market:read",
	humanScope: "market:human-review",
	parsePolicy: parseMarketReviewPolicy,
	refuse: (code) => new MarketServiceError(code),
};

/** The model for the two advisory queries. It may not change while the server runs, and its key has to be a sensitive
 * file, so that no source and no answer can carry it. */
async function openModel(
	{ modelConfigFile, sensitiveFiles }: Settings,
	owner: { customerId: string; employeeId: string },
) {
	if (!modelConfigFile) return undefined;
	const config = await readPrivateReferenceModelConfig(modelConfigFile);
	const { agent, synthesis, judge } = config;
	const guarded = [agent, synthesis, judge].every(
		(profile) => !profile?.credentialRef || sensitiveFiles.some((name) => profile.credentialRef === `file:${name}`),
	);
	if (!guarded || reviewJson(synthesis.owner) !== reviewJson(owner)) throw new MarketServiceError("configuration");
	const assertUnchanged = async () => {
		if (reviewJson(await readPrivateReferenceModelConfig(modelConfigFile)) !== reviewJson(config))
			throw new MarketServiceError("configuration_changed");
	};
	const runtime = createModelRuntime(synthesis, { resolveCredential: createFileModelCredentialResolver(owner) });
	return { runtime, assertUnchanged };
}

/** The rights may end while a model writes, so they are checked on both sides. */
function boundModel(runtime: ModelRuntime, assertCurrent: () => Promise<unknown>): ModelRuntime {
	return {
		publicProfile: () => runtime.publicProfile(),
		fork: () => boundModel(runtime.fork?.() ?? runtime, assertCurrent),
		generate: async (input, caller) => {
			await assertCurrent();
			const result = await runtime.generate(input, caller);
			await assertCurrent();
			return result;
		},
	};
}

export async function loadMarketBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const { customerId, employeeId } = settings.task.scope;
	const model = await openModel(settings, { customerId, employeeId });
	const currentSources = local.currentSources(references);
	const current = async () => {
		await model?.assertUnchanged();
		return currentSources();
	};
	const service = new MarketScenarioService({
		current,
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	const binding = local.serve(
		service,
		(directory, review) => new MarketReviewWorkflow(directory, { ...review, service }),
	);
	return { ...binding, modelRuntime: model && boundModel(model.runtime, current) };
}
