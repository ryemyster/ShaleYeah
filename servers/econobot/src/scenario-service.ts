import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type BoundSource,
	draftedWork,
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
import { priceReader, publishedPrices } from "./prices.js";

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
/** A safe refusal: the code, or in words what the caller may know to correct the call. Never a path, a credential or a source value. */
export class EconomicScenarioError extends Error {
	constructor(
		public readonly code: string,
		help?: string,
	) {
		super(help ?? `Economic scenario blocked: ${code}`);
	}
}
function deny(code: string, help?: string): never {
	throw new EconomicScenarioError(code, help);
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

const MOST_NAMED = 20;
/** After one wrong name, a model told the person that no scenario had been declared. */
function namesOf(scenarios: { reference: { id: string; revision: string } }[]) {
	const names = scenarios.slice(0, MOST_NAMED).map(({ reference: { id, revision } }) => `${id} (${revision})`);
	const more = scenarios.length - names.length;
	return `Call again with the exact name. These scenarios are declared: ${names.join(", ")}${more > 0 ? `, and ${more} more` : ""}`;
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

/** The tables of published prices among the sources of the task. */
function publishedIn({ snapshots }: { snapshots: BoundSource[] }) {
	return snapshots.flatMap(({ source: { artifact }, text }) => {
		const prices = publishedPrices(text);
		return prices.length ? [{ source: artifact.id, prices }] : [];
	});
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
			refuse: (code, help) => new EconomicScenarioError(code, help),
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
		priceOf: ReturnType<typeof priceReader>,
	) {
		const { id, revision, currency, periodUnit, discountRate, basis } = definition;
		const cashFlows = cashFlowsOf(definition, rows);
		const declared = { field: "netCashFlow", unit: currency, origin: "operator-declared" };
		if (!source.units.some((unit) => same(unit, declared))) deny("unit_mismatch");
		const basisSource = (key: (typeof basisKeys)[number]) =>
			snapshots.find((item) => sameRef(item.source.artifact, basis[key]))!;
		const deck = basisSource("priceDeckRef");
		this.checkPrices(deck, definition);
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
		return { reference: { id, revision }, price: priceOf(deck.text, id, periodUnit), input, basis };
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: SourceUse, signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const primary = this.sources.named(packet, "cashFlowSourceRef");
		const { scenarios } = packet.config;
		const rows = cashFlowRows(primary, scenarios);
		const priceOf = priceReader();
		return {
			...packet,
			scenarios: scenarios.map((definition) => this.scenario(packet, primary, rows, definition, priceOf)),
		};
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { scenarios } = packet;
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				scenarios,
				published: publishedIn(packet),
				reviewStatus: "unreviewed",
				authorizesInvestment: false,
			},
			signal,
		);
	}
	async calculate(reference: unknown, selected: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const ref = exactRefSchema.parse(selected);
		const packet = await this.load(reference, who, "read", signal);
		const named = packet.scenarios.find((item) => item.reference.id === ref.id);
		if (named && !sameRef(named.reference, ref)) deny("revision_mismatch", namesOf(packet.scenarios));
		const [scenario] = this.selected(packet, [ref.id]);
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), scenario }, signal);
	}
	private selected(packet: Packet, ids: unknown) {
		// Any name, so that a wrong one is answered with the declared ones, and not as an invalid argument.
		const selected = z.array(z.string().min(1).max(64)).min(1).max(100).parse(ids);
		if (new Set(selected).size !== selected.length) deny("duplicate_scenario");
		const scenarios = selected.map((id) => {
			const scenario = packet.scenarios.find((item) => item.reference.id === id);
			if (!scenario) deny("wrong_scenario_name", namesOf(packet.scenarios));
			const { input, ...declared } = scenario;
			return { ...declared, economics: calculateCashFlows(input) };
		});
		const basisOf = ({ economics, basis }: (typeof scenarios)[number]) =>
			[economics.currency, economics.periodUnit, basis.startDate, basis.nominalReal].join(", ");
		if (new Set(scenarios.map(basisOf)).size > 1) {
			const each = scenarios.slice(0, MOST_NAMED).map((item) => `${item.reference.id}: ${basisOf(item)}`);
			deny(
				"scenario_basis_mismatch",
				`Only scenarios with the same currency, period, start and nominal or real money can be compared. ${each.join(". ")}`,
			);
		}
		return scenarios;
	}
	/** Without `ids`, every declared scenario. */
	async compare(reference: unknown, ids: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const scenarios = this.selected(packet, ids ?? packet.scenarios.map((item) => item.reference.id));
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				scenarios,
				published: publishedIn(packet),
				reviewStatus: "unreviewed",
				authorizesInvestment: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, ids: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		exactRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal),
			// The price is for reading. The reviewer sees the deck itself.
			scenarios = this.selected(packet, ids).map(({ price: _, ...calculated }) => calculated);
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
		const work = draftedWork({
			subject: "economics",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings,
			assumptions,
			uncertainty:
				"Operator-supplied forecasts and financial assumptions require human scenario review. No capital commitment or professional/fiscal certification.",
			blockers: [],
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, scenario }, signal);
	}
}
