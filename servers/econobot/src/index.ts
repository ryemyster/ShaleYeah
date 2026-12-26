#!/usr/bin/env node
/** Measures the CI of one agent. This line does not stay (#1210). */
import { pathToFileURL } from "node:url";
import {
	loadHostModels,
	type MCPServer,
	type ModelRuntime,
	noNoteRequested,
	runMCPServer,
	ServerFactory,
	type ServerRuntimeOptions,
	type ServerTemplate,
	verifyModelOwner,
	writeReviewerNote,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { calculateCashFlows, cashFlowInputSchema } from "./cash-flow.js";
import { loadEconomicBinding } from "./configuration.js";
import { type EconomicEmployeeOptions, economicEmployeeTools } from "./employee-tools.js";

export { calculateCashFlows, cashFlowInputSchema } from "./cash-flow.js";
export interface EconobotOptions extends ServerRuntimeOptions, EconomicEmployeeOptions {
	/** The host's model for optional notes. A tool argument can neither select it nor change it. */
	modelRuntime?: ModelRuntime;
}

function interpret(
	economics: ReturnType<typeof calculateCashFlows>,
	runtime: ModelRuntime | undefined,
	signal?: AbortSignal,
) {
	// The references name customer files, and the note is about the numbers.
	const { inputRef: _input, assumptionRefs: _assumptions, ...numbers } = economics;
	return writeReviewerNote(runtime, {
		signal,
		system:
			"Explain the supplied cash-flow calculations for a human reviewer. Never change numeric results, fill missing inputs, approve assumptions or authorize spending. Unavailable metrics remain unavailable.",
		prompt: `Explain this unreviewed calculation in one short note. Rates use its declared period, not an assumed annual period.\n${JSON.stringify(numbers)}`,
	});
}

export function createEconobotTemplate(options: EconobotOptions = {}): ServerTemplate {
	return {
		name: "econobot",
		description: "Explicit periodic cash-flow calculations; human review and capital authority remain separate",
		persona: {
			name: "Caesar Augustus Economicus",
			role: "Economic calculation tooling",
			expertise: ["Periodic discounted cash flows", "Residual-verified IRR", "Declared scenario comparisons"],
		},
		directories: [],
		tools: [
			ServerFactory.createAnalysisTool(
				"calculate_dcf",
				"Calculate versioned periodic NPV, bounded IRR and period-end payback from explicit source-linked cash flows. No approval or invented inputs.",
				cashFlowInputSchema,
				async (args) => calculateCashFlows(args),
			),
			ServerFactory.createAnalysisTool(
				"analyze_economics",
				"Calculate supplied cash flows, with an optional unreviewed note from the model that the host configured.",
				z.object({ input: cashFlowInputSchema, includeInterpretation: z.boolean().default(false) }).strict(),
				async (args, context, signal) => {
					const { modelRuntime } = options;
					if (args.includeInterpretation && modelRuntime) verifyModelOwner(modelRuntime, context);
					const economics = calculateCashFlows(args.input);
					return {
						economics,
						interpretation: args.includeInterpretation
							? await interpret(economics, modelRuntime, signal)
							: noNoteRequested,
					};
				},
			),
			ServerFactory.createAnalysisTool(
				"sensitivity_analysis",
				"Compare explicit operator-supplied cash-flow scenarios in one currency and period convention. No generated price model or investment approval.",
				z
					.object({
						baseCase: cashFlowInputSchema,
						scenarios: z
							.array(z.object({ id: z.string().min(1).max(128), input: cashFlowInputSchema }).strict())
							.min(1)
							.max(100),
					})
					.strict(),
				async (args) => {
					const baseCase = calculateCashFlows(args.baseCase);
					const scenarios = args.scenarios as { id: string; input: z.infer<typeof cashFlowInputSchema> }[];
					if (new Set(scenarios.map((item) => item.id)).size !== scenarios.length)
						throw new Error("Duplicate scenario identity");
					if (
						scenarios.some(
							(item) => item.input.currency !== baseCase.currency || item.input.periodUnit !== baseCase.periodUnit,
						)
					)
						throw new Error("Scenario currency and period must match the base case");
					return {
						baseCase,
						scenarios: scenarios.map((item) => ({ id: item.id, economics: calculateCashFlows(item.input) })),
						reviewStatus: "unreviewed",
						authorizesInvestment: false,
					};
				},
			),
			...economicEmployeeTools(options),
		],
	};
}

export const EconobotServer = function (options: EconobotOptions = {}) {
	if (!new.target) throw new Error("Econobot requires constructor invocation");
	const instance = new (ServerFactory.createServer(createEconobotTemplate(options)))(options);
	const stop = instance.stop.bind(instance);
	instance.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return instance;
} as unknown as { new (options?: EconobotOptions): MCPServer };
export default EconobotServer;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.ECONOBOT_CONFIG_FILE;
		const { modelRuntime } = await loadHostModels("ECONOBOT");
		runMCPServer(new EconobotServer({ ...(file ? await loadEconomicBinding(file) : {}), modelRuntime }));
	} catch {
		console.error("Econobot startup blocked: private source, task, review or model configuration unavailable");
		process.exitCode = 1;
	}
}
