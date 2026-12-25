import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import { validateContract } from "@shaleyeah/contracts";
import {
	type BoundSource,
	exactRefSchema,
	reviewJson,
	type SourceUse,
	sameRef,
	type TaskPacket,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { calculateCashFlows, cashFlowInputSchema } from "./cash-flow.js";

const id = z
	.string()
	.min(1)
	.max(64)
	.regex(/^[a-z][a-z0-9._:-]*$/);
const financialBasisSchema = z
	.object({
		version: z.literal("0.1.0"),
		assumptionsRef: exactRefSchema,
		forecastRef: exactRefSchema,
		priceDeckRef: exactRefSchema,
		priceDeckAsOf: z.iso.datetime(),
		costRef: exactRefSchema,
		ownershipRef: exactRefSchema,
		taxRoyaltyRef: exactRefSchema,
		workingInterest: z.number().finite().min(0).max(1),
		revenueInterest: z.number().finite().min(0).max(1),
		cashFlowBasis: z.literal("net-entity"),
		moneyScale: z.literal(1),
		nominalReal: z.enum(["nominal", "real"]),
		startDate: z.iso.date(),
		limitations: z.array(z.string().min(1).max(2048)).max(32),
	})
	.strict();
export const scenarioDefinitionSchema = z
	.object({
		id,
		revision: exactRefSchema.shape.revision,
		currency: cashFlowInputSchema.shape.currency,
		periodUnit: cashFlowInputSchema.shape.periodUnit,
		discountRate: cashFlowInputSchema.shape.discountRate,
		basis: financialBasisSchema,
	})
	.strict();
type ScenarioDefinition = z.infer<typeof scenarioDefinitionSchema>;
/** What the operator's settings name beside the task: the cash flows, and the declared scenarios. */
export const references = ["cashFlowSourceRef"] as const;
interface Declared {
	scenarios: ScenarioDefinition[];
}
interface EconomicScenarioOptions extends TaskSourceOptions {
	maxPriceAgeSeconds: number;
}
/** The cash flows and what they rest on: assumptions, forecast, prices, costs, ownership and taxes. */
const MAX_SOURCES = 16;
export class EconomicScenarioError extends Error {
	constructor(public readonly code: string) {
		super(`Economic scenario blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new EconomicScenarioError(code);
}
const same = (left: unknown, right: unknown) => reviewJson(left) === reviewJson(right);
const basisKeys = [
	"assumptionsRef",
	"forecastRef",
	"priceDeckRef",
	"costRef",
	"ownershipRef",
	"taxRoyaltyRef",
] as const;
function number(value: string) {
	if (
		typeof value !== "string" ||
		value.length > 128 ||
		!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value) ||
		!Number.isFinite(Number(value))
	)
		deny("invalid_cash_flow_rows");
	return Number(value);
}

/** How much more or less NPV each scenario has than the first one. Everyone asks, and a model that subtracts
 * by itself gets it wrong. */
function npvDifferences(
	scenarios: { reference: { id: string; revision: string }; economics: ReturnType<typeof calculateCashFlows> }[],
) {
	const [first, ...others] = scenarios;
	const from = first.economics.npv.value;
	return others.map(({ reference, economics: { npv, currency } }) => ({
		scenario: reference,
		comparedWith: first.reference,
		...(from === null || npv.value === null
			? { status: "unavailable", value: null, reason: "npv_unavailable" }
			: { status: "available", value: npv.value - from, currency }),
	}));
}

/** Every scenario once, and each part of its basis is a source of the task. */
function checkScenarios({ task, scenarios }: { task: { inputs: { id: string; revision: string }[] } } & Declared) {
	if (new Set(scenarios.map(({ id }) => id)).size !== scenarios.length) deny("duplicate_scenario");
	for (const { basis } of scenarios)
		for (const key of basisKeys)
			if (!task.inputs.some((item) => sameRef(item, basis[key]))) deny("basis_source_missing");
}

const cells = (text: string): string[][] => parse(text, { bom: true, skip_empty_lines: true, max_record_size: 16384 });

/** The cash flows of the declared scenarios, and of no other. */
function cashFlowRows({ text }: BoundSource, scenarios: ScenarioDefinition[]) {
	const rows = cells(text);
	const header = rows.shift();
	if (
		!same(header, ["scenarioId", "scenarioRevision", "period", "netCashFlow"]) ||
		!rows.length ||
		rows.length > 60100 ||
		rows.some((row) => row.length !== 4)
	)
		deny("invalid_cash_flow_rows");
	if (rows.some(([id]) => !scenarios.some((scenario) => scenario.id === id))) deny("unknown_scenario");
	return rows;
}

/** One amount for every period, from zero and without a gap. */
function cashFlowsOf({ id, revision }: ScenarioDefinition, rows: string[][]) {
	const selected = rows.filter((row) => row[0] === id);
	if (selected.length < 2 || selected.length > 601 || selected.some((row) => row[1] !== revision))
		deny("scenario_input_missing");
	const indexed = selected
		.map((row) => ({ period: number(row[2]), value: number(row[3]) }))
		.sort((a, b) => a.period - b.period);
	if (indexed.some((row, index) => row.period !== index)) deny("period_mismatch");
	return indexed.map(({ value }) => value);
}

/** The declared shares have to be those in the ownership file. */
function checkOwnership({ text }: BoundSource, { id, basis }: ScenarioDefinition) {
	const owners = cells(text);
	const header = owners.shift();
	if (!same(header, ["scenarioId", "workingInterest", "revenueInterest"]) || owners.some((row) => row.length !== 3))
		deny("ownership_mismatch");
	const matching = owners.filter((row) => row[0] === id);
	if (
		matching.length !== 1 ||
		number(matching[0][1]) !== basis.workingInterest ||
		number(matching[0][2]) !== basis.revenueInterest
	)
		deny("ownership_mismatch");
}

type Packet = Awaited<ReturnType<EconomicScenarioService["load"]>>;

/** Turns the operator's declared scenarios into inputs of the cash-flow calculator, which does the arithmetic. */
export class EconomicScenarioService extends TaskSourceService<(typeof references)[number], Declared> {
	private readonly now: () => number;
	private readonly maxPriceAgeSeconds: number;
	constructor(options: EconomicScenarioOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			settings: { scenarios: z.array(scenarioDefinitionSchema).min(1).max(100) },
			check: checkScenarios,
			formats: ["csv"],
			scopes: ["economics:read", "source:read"],
			refuse: (code) => new EconomicScenarioError(code),
		});
		const { clock = () => new Date(), maxPriceAgeSeconds } = options;
		if (!Number.isSafeInteger(maxPriceAgeSeconds) || maxPriceAgeSeconds < 1 || maxPriceAgeSeconds > 31536000)
			deny("configuration");
		this.now = () => clock().getTime();
		this.maxPriceAgeSeconds = maxPriceAgeSeconds;
	}
	/** The prices are those of the declared date, and not too old. */
	private checkPrices({ source }: BoundSource, { basis: { priceDeckAsOf } }: ScenarioDefinition) {
		const age = this.now() - Date.parse(priceDeckAsOf);
		if (!(age >= 0 && age <= this.maxPriceAgeSeconds * 1000)) deny("stale_price_basis");
		if (Date.parse(source.evidence.asOf) !== Date.parse(priceDeckAsOf)) deny("price_source_mismatch");
	}
	private scenario(
		{ snapshots }: TaskPacket<(typeof references)[number], Declared>,
		{ source }: BoundSource,
		rows: string[][],
		definition: ScenarioDefinition,
	) {
		const { id, revision, currency, periodUnit, discountRate, basis } = definition;
		const cashFlows = cashFlowsOf(definition, rows);
		const declared = { field: "netCashFlow", unit: currency, origin: "operator-declared" };
		if (!source.units.some((unit) => same(unit, declared))) deny("unit_mismatch");
		const basisSource = (key: (typeof basisKeys)[number]) =>
			snapshots.find((item) => sameRef(item.source.artifact, basis[key]))!;
		this.checkPrices(basisSource("priceDeckRef"), definition);
		checkOwnership(basisSource("ownershipRef"), definition);
		const input = cashFlowInputSchema.parse({
			contractVersion: "0.1.0",
			cashFlows,
			currency,
			periodUnit,
			discountRate,
			inputRef: { id: source.artifact.id, revision: source.artifact.revision },
			assumptionRefs: basisKeys.map((key) => basis[key]),
		});
		return { reference: { id, revision }, input, basis };
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: SourceUse, signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const primary = this.sources.named(packet, "cashFlowSourceRef");
		const { scenarios } = packet.config;
		const rows = cashFlowRows(primary, scenarios);
		return { ...packet, scenarios: scenarios.map((definition) => this.scenario(packet, primary, rows, definition)) };
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { scenarios } = packet;
		return this.sources.deliver(
			packet,
			{ ...this.sources.provenance(packet), scenarios, reviewStatus: "unreviewed", authorizesInvestment: false },
			signal,
		);
	}
	async calculate(reference: unknown, selected: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const ref = exactRefSchema.parse(selected);
		const packet = await this.load(reference, who, "read", signal);
		const scenario = packet.scenarios.find((item) => sameRef(item.reference, ref));
		if (!scenario) deny("revision_mismatch");
		const { input, ...named } = scenario;
		return this.sources.deliver(
			packet,
			{ ...this.sources.provenance(packet), ...named, economics: calculateCashFlows(input) },
			signal,
		);
	}
	private selected(packet: Packet, ids: unknown) {
		const selected = z.array(id).min(1).max(100).parse(ids);
		if (new Set(selected).size !== selected.length) deny("duplicate_scenario");
		const scenarios = selected.map((id) => {
			const scenario = packet.scenarios.find((item) => item.reference.id === id);
			if (!scenario) deny("scenario_input_missing");
			return { reference: scenario.reference, basis: scenario.basis, economics: calculateCashFlows(scenario.input) };
		});
		if (
			scenarios.some(
				(item) =>
					item.economics.currency !== scenarios[0].economics.currency ||
					item.economics.periodUnit !== scenarios[0].economics.periodUnit ||
					item.basis.nominalReal !== scenarios[0].basis.nominalReal ||
					item.basis.startDate !== scenarios[0].basis.startDate,
			)
		)
			deny("scenario_basis_mismatch");
		return scenarios;
	}
	async compare(reference: unknown, ids: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const scenarios = this.selected(packet, ids);
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				scenarios,
				npvDifferences: npvDifferences(scenarios),
				reviewStatus: "unreviewed",
				authorizesInvestment: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, ids: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		exactRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal),
			scenarios = this.selected(packet, ids);
		const scenario = {
			version: "0.1.0",
			taskRef: this.sources.provenance(packet).taskRef,
			scenarioIds: scenarios.map((item) => item.reference.id),
			scenarios,
			reviewStatus: "unreviewed",
			authorizesInvestment: false,
		};
		const evidenceIds = packet.snapshots.map(({ source }) => source.evidence.id);
		const assumptions = scenarios.map((item) => ({
			id: `${item.reference.id}.basis`,
			statement: `Operator-declared financial scenario, not professional certification: ${reviewJson({ basis: item.basis, discountRate: item.economics.discountRate, periodUnit: item.economics.periodUnit })}`,
			evidenceIds,
		}));
		const findings = scenarios.flatMap((item) =>
			(["npv", "irr", "payback"] as const).map((name) => {
				const metric = item.economics[name];
				const unit =
					name === "npv"
						? item.economics.currency
						: name === "irr"
							? `fraction_per_${item.economics.periodUnit}`
							: item.economics.periodUnit;
				return metric.status === "available"
					? {
							id: `${item.reference.id}.${name}`,
							basis: "assumed",
							value: metric.value,
							unit,
							evidenceIds,
							assumptionIds: [`${item.reference.id}.basis`],
						}
					: {
							id: `${item.reference.id}.${name}`,
							basis: "unknown",
							value: null,
							unit,
							reason: metric.reason,
							evidenceIds: [],
							assumptionIds: [],
						};
			}),
		);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.economics.${identity}`,
				revision,
				uri: `urn:shaleyeah:economics:${identity}:${encodeURIComponent(revision)}`,
			},
			status: "ready_for_review",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings,
			assumptions,
			uncertainty:
				"Operator-supplied forecasts and financial assumptions require human scenario review. No capital commitment or professional/fiscal certification.",
			blockers: [],
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, scenario }, signal);
	}
}
