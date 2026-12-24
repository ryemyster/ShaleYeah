import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type ArtifactRef,
	type PluggableSourceArtifact,
	validateContract,
	validateSourceContract,
} from "@shaleyeah/contracts";
import { reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";
import { calculateForecast, forecastContextSchema, type NumericMetric, rateAt } from "./arps.js";
import { periodBasisSchema, periodHistorySchema, ratesFromPeriods } from "./period-history.js";
import { deny, ProductionForecastError } from "./production-error.js";
import { generateTypeCurve } from "./type-curve.js";

export { ProductionForecastError };

export const forecastRefSchema = z
	.object({ id: z.string().min(1).max(128), revision: z.string().min(1).max(128) })
	.strict();
const label = z.string().min(1).max(2048);
const identity = z
	.string()
	.min(1)
	.max(64)
	.regex(/^[a-z][a-z0-9._:-]*$/);
const sourceBasis = {
	version: z.literal("0.1.0"),
	formation: label,
	product: forecastContextSchema.shape.product,
	rateUnit: forecastContextSchema.shape.rateUnit,
	timeBasis: forecastContextSchema.shape.timeBasis,
	timeConvention: z.literal("calendar-elapsed"),
	sourceGrain: z.literal("well"),
};
const observationSchema = z
	.object({
		elapsedTime: z.number().finite().nonnegative(),
		observedAt: z.iso.datetime(),
		rate: z.number().finite().positive(),
		operation: z.literal("producing"),
	})
	.strict();
/** Ten years. Regulators publish a year of production long after it ended, and an older well can be an
 * analog. The operator sets the limit for each task; there is no default. */
export const MAX_OBSERVATION_AGE_SECONDS = 315_360_000;

/** Where a history file holds its amounts. The source must declare their unit for exactly this field. */
const UNIT_FIELDS = { "instantaneous-rate": "wells.observations.rate", "period-volume": "wells.periods.volume" };
export const productionHistorySchema = z
	.object({
		...sourceBasis,
		observationKind: z.literal("instantaneous-rate"),
		wells: z
			.array(
				z
					.object({
						wellRef: forecastRefSchema,
						evidenceKind: z.enum(["observed", "synthetic"]),
						origin: z.iso.datetime(),
						observations: z.array(observationSchema).min(1).max(1200),
					})
					.strict(),
			)
			.min(1)
			.max(64),
	})
	.strict();
export const operatingBasisSchema = z
	.object({
		...sourceBasis,
		wells: z.array(forecastRefSchema).min(1).max(64),
		operatingBasis: label,
		/** Required for monthly volumes, and only for them. */
		periodBasis: periodBasisSchema.optional(),
		limitations: z.array(label).min(1).max(32),
	})
	.strict();
export const forecastDefinitionSchema = z
	.object({
		id: identity,
		revision: forecastRefSchema.shape.revision,
		bFactor: z.number().finite().min(0).max(2),
		horizon: forecastContextSchema.shape.horizon,
		economicLimitRate: forecastContextSchema.shape.economicLimitRate,
		forecastTimes: forecastContextSchema.shape.forecastTimes,
		fitUntil: z.number().finite().positive(),
		minimumTrainingObservations: z.number().int().min(3).max(1200),
		minimumHoldoutObservations: z.number().int().min(1).max(1200),
		maxFitRelativeRmse: z.number().finite().nonnegative().max(100),
		maxHoldoutRelativeRmse: z.number().finite().nonnegative().max(100),
	})
	.strict();
const assumptionsSchema = z
	.object({ version: z.literal("0.1.0"), forecasts: z.array(forecastDefinitionSchema).min(1).max(100) })
	.strict();
const historySchema = z.discriminatedUnion("observationKind", [productionHistorySchema, periodHistorySchema]);

/** Every history as dated rates. Monthly volumes become rates only as the engineer declared. */
function datedRates(
	reported: z.infer<typeof historySchema>,
	basis: z.infer<typeof operatingBasisSchema>,
): { history: z.infer<typeof productionHistorySchema>; periods?: ReturnType<typeof ratesFromPeriods>["periods"] } {
	const { periodBasis } = basis;
	if (reported.observationKind === "instantaneous-rate")
		return periodBasis ? deny("basis_mismatch") : { history: reported };
	return ratesFromPeriods(reported, periodBasis ?? deny("period_basis_missing"));
}

const configurationSchema = z
	.object({
		task: z.unknown(),
		authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
		historySourceRef: forecastRefSchema,
		basisSourceRef: forecastRefSchema,
		assumptionsSourceRef: forecastRefSchema,
	})
	.strict();
export interface ForecastSource {
	bytes: Uint8Array;
	artifact: PluggableSourceArtifact;
}
export interface ProductionForecastOptions {
	/** Host-owned current task and grant revision. A model cannot supply authority. */
	current: () => Promise<unknown>;
	/** Installed connector enforces read/export rights on every source access. */
	fetchSource: (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => Promise<ForecastSource>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	maxObservationAgeSeconds: number;
	clock?: () => Date;
}
const same = (a: unknown, b: unknown) => reviewJson(a) === reviewJson(b);
const sameRef = (a: { id: string; revision: string }, b: { id: string; revision: string }) =>
	a.id === b.id && a.revision === b.revision;
const available = (value: number): NumericMetric =>
	Number.isFinite(value)
		? { status: "available", value }
		: { status: "unavailable", value: null, reason: "numeric_range" };
const unavailable = (reason: string): NumericMetric => ({ status: "unavailable", value: null, reason });

type History = z.infer<typeof productionHistorySchema>;
type OperatingBasis = z.infer<typeof operatingBasisSchema>;
type Definition = z.infer<typeof forecastDefinitionSchema>;
type ForecastContext = z.infer<typeof forecastContextSchema>;

/** The product, the history and the declared source must agree on one unit. */
function checkUnits(reported: z.infer<typeof historySchema>, units: PluggableSourceArtifact["units"]): void {
	const { observationKind, product, rateUnit } = reported;
	const unit = observationKind === "period-volume" ? reported.volumeUnit : rateUnit;
	const rate = observationKind === "period-volume" ? `${unit}/day` : unit;
	const declared = { field: UNIT_FIELDS[observationKind], unit, origin: "operator-declared" };
	const agrees = rate === rateUnit && (product === "oil") === (rateUnit === "bbl/day");
	if (!agrees || !units.some((item) => same(item, declared))) deny("unit_mismatch");
}

/** The operating basis must be about exactly these wells, in the same units and time. */
function checkSameBasis(history: History, basis: OperatingBasis): void {
	for (const key of ["formation", "product", "rateUnit", "timeBasis", "timeConvention", "sourceGrain"] as const)
		if (!same(history[key], basis[key])) deny("basis_mismatch");
	const wells = history.wells.map(({ wellRef }) => wellRef);
	const distinct = (refs: readonly { id: string }[]) => new Set(refs.map(({ id }) => id)).size === refs.length;
	if (
		!distinct(wells) ||
		!distinct(basis.wells) ||
		!same(wells.map(reviewJson).sort(), basis.wells.map(reviewJson).sort())
	)
		deny("well_identity_mismatch");
}

/** The declared times and the calendar must say the same, from time zero and in order. */
function checkObservationTimes({ origin, observations }: History["wells"][number], daysPerUnit: number, now: number) {
	for (const [index, { observedAt, elapsedTime }] of observations.entries()) {
		const observed = Date.parse(observedAt);
		const agrees = Math.abs(observed - Date.parse(origin) - elapsedTime * daysPerUnit * 86_400_000) <= 1;
		const inOrder = index === 0 ? elapsedTime === 0 : elapsedTime > observations[index - 1].elapsedTime;
		if (!agrees || !inOrder || observed > now) deny("observation_time_mismatch");
	}
}

function checkHorizon({ fitUntil, horizon }: Definition, history: History): void {
	const last = Math.max(...history.wells.map(({ observations }) => observations.at(-1)!.elapsedTime));
	if (fitUntil >= horizon || last > horizon) deny("forecast_time_mismatch");
}

/** What the reviewer must know when the rates come from monthly volumes. */
function periodStatement({
	basis,
	periods,
}: Pick<ReturnType<typeof datedRates>, "periods"> & { basis: OperatingBasis }) {
	if (!periods || !basis.periodBasis) return "";
	const excluded = periods.reduce((sum, well) => sum + well.excluded.length, 0);
	return ` Rates are monthly volumes per producing day, placed in the middle of the month, for months with at least ${basis.periodBasis.minimumDaysProduced} producing days; ${excluded} months gave no rate and are listed.`;
}

type FittedWell = ReturnType<typeof generateTypeCurve>["wells"][number];

interface Ahead {
	fitRelativeRmse?: NumericMetric;
	relativeRmse?: NumericMetric;
	volume?: NumericMetric;
	interval?: { start: number; end: number } | null;
}

/** What one fitted curve gives after the last observation, and how far it is from the rates it never saw. */
function lookAhead(
	well: History["wells"][number],
	{ fitUntil }: Definition,
	{ initialRate, nominalDecline, bFactor, rmseRate }: NonNullable<FittedWell["fit"]>,
	context: ForecastContext,
): Ahead {
	const training = well.observations.filter((point) => point.elapsedTime <= fitUntil);
	const holdout = well.observations.filter((point) => point.elapsedTime > fitUntil);
	const last = well.observations.at(-1)!.elapsedTime;
	const scale = Math.max(...training.map((point) => point.rate));
	const fitRelativeRmse = available(rmseRate / scale);
	const parameters = { initialRate, nominalDecline, bFactor };
	const predicted = calculateForecast({ ...context, ...parameters, forecastTimes: [last] });
	if (predicted.status !== "available") return { fitRelativeRmse };
	const { end } = predicted.interval!;
	const missed = holdout.map(({ elapsedTime, rate }) => {
		const modeled = elapsedTime > end ? 0 : rateAt(initialRate, nominalDecline, bFactor, elapsedTime);
		return ((modeled - rate) / scale) ** 2;
	});
	const total = missed.reduce((sum, square) => sum + square, 0);
	return {
		fitRelativeRmse,
		relativeRmse: missed.length ? available(Math.sqrt(total / missed.length)) : unavailable("no_holdout_history"),
		volume: available(Math.max(0, predicted.cumulativeProduction.value! - predicted.forecast[0].cumulativeProduction)),
		interval: { start: last, end: Math.max(last, end) },
	};
}

/** One well's remaining volume, and whether its fit meets the thresholds that the engineer declared. */
function judgeWell(
	well: History["wells"][number],
	fitted: FittedWell,
	definition: Definition,
	{ volumeUnit, ...context }: ForecastContext & { volumeUnit: string },
) {
	const { wellRef, observations } = well;
	const usable = fitted.status === "available" && fitted.fit;
	const missing = unavailable(fitted.reason ?? "fit_unavailable");
	const {
		fitRelativeRmse = missing,
		relativeRmse = unavailable("fit_unavailable"),
		volume = missing,
		interval = null,
	}: Ahead = usable ? lookAhead(well, definition, usable, context) : {};
	const trainingCount = observations.filter((point) => point.elapsedTime <= definition.fitUntil).length;
	const holdoutCount = observations.length - trainingCount;
	const within = ({ value }: NumericMetric, most: number) => value !== null && value <= most;
	const passed =
		trainingCount >= definition.minimumTrainingObservations &&
		holdoutCount >= definition.minimumHoldoutObservations &&
		within(fitRelativeRmse, definition.maxFitRelativeRmse) &&
		within(relativeRmse, definition.maxHoldoutRelativeRmse) &&
		volume.status === "available";
	return {
		remaining: {
			wellRef,
			interval,
			volumeUnit,
			volumeBasis: "future-only-after-last-observation",
			cumulativeProduction: volume,
		},
		validation: {
			...{ wellRef, trainingCount, holdoutCount, fitRelativeRmse, relativeRmse },
			status: passed ? "passed" : "failed",
		},
	};
}

/** Normalized source mapping and observed diagnostics. Numerical fitting/integration stays in #712's kernel. */
export class ProductionForecastService {
	constructor(private readonly options: ProductionForecastOptions) {
		const limits = [
			[options.maxSourceAgeSeconds, 31_536_000],
			[options.maxObservationAgeSeconds, MAX_OBSERVATION_AGE_SECONDS],
		];
		for (const [seconds, most] of limits)
			if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > most) deny("configuration");
		if ([options.current, options.fetchSource, options.contentGuard].some((fn) => typeof fn !== "function"))
			deny("configuration");
	}
	private now() {
		const now = (this.options.clock?.() ?? new Date()).getTime();
		if (!Number.isFinite(now)) deny("configuration");
		return now;
	}
	private fresh(date: string, maximum: number) {
		const age = this.now() - Date.parse(date);
		if (!Number.isFinite(age) || age < 0 || age > maximum * 1000) deny("stale_source");
	}
	private async configuration() {
		// Keep an immutable comparison snapshot even if a host returns mutable records.
		const config = configurationSchema.parse(structuredClone(await this.options.current()));
		const task = validateContract(config.task);
		if (task.kind !== "task-assignment" || ["completed", "cancelled", "failed"].includes(task.status))
			deny("task_unavailable");
		if (task.inputs.length !== 3 || new Set(task.inputs.map((item) => item.id)).size !== 3) deny("invalid_sources");
		const refs = [config.historySourceRef, config.basisSourceRef, config.assumptionsSourceRef];
		if (
			new Set(refs.map((ref) => ref.id)).size !== 3 ||
			refs.some((ref) => !task.inputs.some((item) => sameRef(item, ref)))
		)
			deny("source_binding_mismatch");
		return { ...config, task };
	}
	private async assertCurrent(
		config: Awaited<ReturnType<ProductionForecastService["configuration"]>>,
		signal?: AbortSignal,
	) {
		if (!same(config, await this.configuration())) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
	}
	private async fetchBound(
		reference: ArtifactRef,
		config: Awaited<ReturnType<ProductionForecastService["configuration"]>>,
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) {
		if (signal?.aborted) deny("cancelled");
		if (who.customerId !== config.task.scope.customerId || who.employeeId !== config.task.scope.employeeId)
			deny("access_denied");
		const fetched = await this.options.fetchSource(
			{ id: reference.id, revision: reference.revision },
			who,
			operation,
			signal,
		);
		const source = validateSourceContract(fetched.artifact, {
			expectedScope: config.task.scope,
			expectedTaskRevision: config.task.revision,
		});
		if (source.kind !== "source-artifact" || source.format !== "json" || !same(source.artifact, reference))
			deny("source_binding_mismatch");
		if (
			!(fetched.bytes instanceof Uint8Array) ||
			fetched.bytes.byteLength > 8_000_000 ||
			fetched.bytes.byteLength !== source.byteLength ||
			createHash("sha256").update(fetched.bytes).digest("hex") !== source.evidence.hash.value
		)
			deny("source_binding_mismatch");
		// Copy before awaiting host guards: the connector's buffer may be reused.
		const bytes = Uint8Array.from(fetched.bytes),
			text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		if (!(await this.options.contentGuard(text)) || !(await this.options.contentGuard(reviewJson(source))))
			deny("unsafe_content");
		this.fresh(source.evidence.asOf, this.options.maxSourceAgeSeconds);
		if (signal?.aborted) deny("cancelled");
		return { source, bytes, text };
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		const ref = forecastRefSchema.parse(reference),
			config = await this.configuration();
		if (!sameRef(ref, config.task)) deny("revision_mismatch");
		const snapshots: Awaited<ReturnType<ProductionForecastService["fetchBound"]>>[] = [];
		let size = 0;
		for (const input of config.task.inputs) {
			const snapshot = await this.fetchBound(input, config, who, operation, signal);
			size += snapshot.bytes.byteLength;
			if (size > 8_000_000) deny("source_limit");
			snapshots.push(snapshot);
		}
		const snapshot = (reference: { id: string; revision: string }) =>
			snapshots.find((item) => sameRef(item.source.artifact, reference))!;
		const reported = historySchema.parse(JSON.parse(snapshot(config.historySourceRef).text));
		const basis = operatingBasisSchema.parse(JSON.parse(snapshot(config.basisSourceRef).text));
		const { history, periods } = datedRates(reported, basis);
		const assumptions = assumptionsSchema.parse(JSON.parse(snapshot(config.assumptionsSourceRef).text));
		checkUnits(reported, snapshot(config.historySourceRef).source.units);
		checkSameBasis(history, basis);
		if (new Set(assumptions.forecasts.map((forecast) => forecast.id)).size !== assumptions.forecasts.length)
			deny("duplicate_forecast");
		for (const well of history.wells) {
			checkObservationTimes(well, history.timeBasis.daysPerUnit, this.now());
			this.fresh(well.observations.at(-1)!.observedAt, this.options.maxObservationAgeSeconds);
		}
		for (const forecast of assumptions.forecasts) {
			forecastContextSchema.parse(this.context(config, history, forecast));
			checkHorizon(forecast, history);
		}
		if (!(await this.options.contentGuard(reviewJson(config)))) deny("unsafe_content");
		await this.assertCurrent(config, signal);
		return { config, snapshots, history, periods, basis, assumptions };
	}
	private context(
		config: Awaited<ReturnType<ProductionForecastService["configuration"]>>,
		history: History,
		definition: Definition,
	): ForecastContext {
		return {
			contractVersion: "0.1.0",
			product: history.product,
			rateUnit: history.rateUnit,
			timeBasis: history.timeBasis,
			horizon: definition.horizon,
			economicLimitRate: definition.economicLimitRate,
			forecastTimes: definition.forecastTimes,
			inputRef: config.historySourceRef,
			assumptionRefs: [config.basisSourceRef, config.assumptionsSourceRef],
		};
	}
	private calculateBound(packet: Awaited<ReturnType<ProductionForecastService["load"]>>, definition: Definition) {
		const context = this.context(packet.config, packet.history, definition);
		const modeled = generateTypeCurve({
			...context,
			formation: packet.history.formation,
			basis: {
				kind: "analog-history",
				bFactor: definition.bFactor,
				analogWells: packet.history.wells.map((well) => ({
					wellRef: well.wellRef,
					evidenceKind: well.evidenceKind,
					observations: well.observations
						.filter((point) => point.elapsedTime <= definition.fitUntil)
						.map(({ elapsedTime, rate }) => ({ elapsedTime, rate })),
				})),
			},
		});
		const wells = packet.history.wells.map((well, index) =>
			judgeWell(well, modeled.wells[index], definition, { ...context, volumeUnit: modeled.volumeUnit }),
		);
		const remaining = wells.map((well) => well.remaining);
		const validation = wells.map((well) => well.validation);
		return {
			reference: { id: definition.id, revision: definition.revision },
			definition,
			modeled,
			remaining,
			validation,
			quality: {
				status: validation.every((item) => item.status === "passed") ? "passed" : "failed",
				thresholds: {
					minimumTrainingObservations: definition.minimumTrainingObservations,
					minimumHoldoutObservations: definition.minimumHoldoutObservations,
					maxFitRelativeRmse: definition.maxFitRelativeRmse,
					maxHoldoutRelativeRmse: definition.maxHoldoutRelativeRmse,
				},
			},
			uncertainty: modeled.uncertainty,
			reviewStatus: "unreviewed",
			authorizesReserves: false,
		};
	}
	private selected(packet: Awaited<ReturnType<ProductionForecastService["load"]>>, ids: unknown) {
		const parsed = z.array(identity).min(1).max(100).parse(ids);
		if (new Set(parsed).size !== parsed.length) deny("duplicate_forecast");
		return parsed.map((id) => {
			const definition = packet.assumptions.forecasts.find((definition) => definition.id === id);
			if (!definition) deny("forecast_missing");
			return this.calculateBound(packet, definition);
		});
	}
	private publicPacket(packet: Awaited<ReturnType<ProductionForecastService["load"]>>) {
		return {
			taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
			sourceArtifact: packet.snapshots.find((snapshot) =>
				sameRef(snapshot.source.artifact, packet.config.historySourceRef),
			)!.source,
			sourceArtifacts: packet.snapshots.map((snapshot) => snapshot.source),
			...(packet.periods ? { periods: packet.periods } : {}),
		};
	}
	private async deliver<T>(
		packet: Awaited<ReturnType<ProductionForecastService["load"]>>,
		result: T,
		signal?: AbortSignal,
	): Promise<T> {
		if (!(await this.options.contentGuard(reviewJson(result)))) deny("unsafe_content");
		await this.assertCurrent(packet.config, signal);
		for (const snapshot of packet.snapshots)
			this.fresh(snapshot.source.evidence.asOf, this.options.maxSourceAgeSeconds);
		for (const well of packet.history.wells)
			this.fresh(well.observations.at(-1)!.observedAt, this.options.maxObservationAgeSeconds);
		return result;
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { wells, ...history } = packet.history;
		const { limitations, ...basis } = packet.basis;
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				history: {
					...history,
					wells: wells.map(({ observations, ...well }) => ({
						...well,
						observationCount: observations.length,
						firstObservation: observations[0],
						lastObservation: observations.at(-1)!,
					})),
				},
				basis: { ...basis, limitationCount: limitations.length },
				forecasts: packet.assumptions.forecasts.map(({ forecastTimes, ...definition }) => ({
					...definition,
					forecastPointCount: forecastTimes.length,
				})),
				reviewStatus: "unreviewed",
				authorizesReserves: false,
			},
			signal,
		);
	}
	async calculate(reference: unknown, selected: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const ref = forecastRefSchema.parse(selected),
			packet = await this.load(reference, who, "read", signal);
		const definition = packet.assumptions.forecasts.find((item) => sameRef(item, ref));
		if (!definition) deny("revision_mismatch");
		return this.deliver(
			packet,
			{ ...this.publicPacket(packet), calculation: this.calculateBound(packet, definition) },
			signal,
		);
	}
	async compare(reference: unknown, ids: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				forecasts: this.selected(packet, ids),
				reviewStatus: "unreviewed",
				authorizesReserves: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, ids: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		forecastRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal),
			forecasts = this.selected(packet, ids);
		const evidenceIds = packet.snapshots.map((item) => item.source.evidence.id);
		const assumptions = forecasts.map((item) => ({
			id: `${item.reference.id}.basis`,
			statement: `Declared fixed-b Arps assumption b=${item.definition.bFactor}, fit until ${item.definition.fitUntil}, horizon ${item.definition.horizon} (${reviewJson(packet.history.timeBasis)}), daily-rate unit ${packet.history.rateUnit}, cutoff ${item.definition.economicLimitRate}. Operating basis: ${packet.basis.operatingBasis}.${periodStatement(packet)} Full forecast grid, validation thresholds and limitations remain in the source-linked forecast packet. This is not reserves certification.`,
			evidenceIds,
		}));
		const blockers = forecasts
			.filter((item) => item.quality.status !== "passed")
			.map((item) => ({
				code: "missing_input",
				message: `Forecast ${item.reference.id} failed configured history/validation requirements`,
				references: [item.reference],
			}));
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.reservoir.${identity}`,
				revision,
				uri: `urn:shaleyeah:reservoir:${identity}:${encodeURIComponent(revision)}`,
			},
			status: blockers.length ? "blocked" : "ready_for_review",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((item) => item.source.evidence),
			findings: forecasts.map((item) => {
				const metric = item.modeled.cumulativeProduction;
				return metric.status === "available"
					? {
							id: `${item.reference.id}.modeled-volume`,
							basis: "assumed",
							value: metric.value,
							unit: item.modeled.volumeUnit,
							evidenceIds,
							assumptionIds: [`${item.reference.id}.basis`],
						}
					: {
							id: `${item.reference.id}.modeled-volume`,
							basis: "unknown",
							value: null,
							reason: metric.reason,
							unit: item.modeled.volumeUnit,
							evidenceIds: [],
							assumptionIds: [],
						};
			}),
			assumptions,
			uncertainty:
				"Finite modeled volumes are not observed cumulative production or certified reserves. No calibrated uncertainty model or field/capital authority.",
			blockers,
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		const forecast = {
			version: "0.1.0",
			taskRef: this.publicPacket(packet).taskRef,
			forecastIds: forecasts.map((item) => item.reference.id),
			forecasts,
			basis: packet.basis,
			...(packet.periods ? { periods: packet.periods } : {}),
			reviewStatus: "unreviewed",
			authorizesReserves: false,
		};
		return this.deliver(packet, { ...this.publicPacket(packet), work, forecast }, signal);
	}
	private async source(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		const ref = forecastRefSchema.parse(reference),
			config = await this.configuration();
		const input = config.task.inputs.find((item) => sameRef(item, ref));
		if (!input) deny("source_binding_mismatch");
		const snapshot = await this.fetchBound(input, config, who, operation, signal);
		await this.assertCurrent(config, signal);
		this.fresh(snapshot.source.evidence.asOf, this.options.maxSourceAgeSeconds);
		return snapshot;
	}
	async readSource(reference: unknown, who: SourcePrincipal, offset = 0, maxChars = 16000, signal?: AbortSignal) {
		if (
			!Number.isSafeInteger(offset) ||
			offset < 0 ||
			!Number.isSafeInteger(maxChars) ||
			maxChars < 1 ||
			maxChars > 32000
		)
			deny("invalid_pagination");
		const snapshot = await this.source(reference, "read", who, signal);
		return {
			sourceArtifact: snapshot.source,
			text: snapshot.text.slice(offset, offset + maxChars),
			offset,
			nextOffset: offset + maxChars < snapshot.text.length ? offset + maxChars : null,
		};
	}
	async sourceMetadata(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		return { sourceArtifact: (await this.source(reference, operation, who, signal)).source, operation };
	}
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		const config = await this.configuration(),
			input = config.task.inputs.find((item) => item.id === id);
		if (!input) deny("source_binding_mismatch");
		const snapshot = await this.source({ id: input.id, revision: input.revision }, "export", who, signal);
		return {
			artifact: {
				artifact: snapshot.source.artifact,
				evidence: snapshot.source.evidence,
				retrievedAt: snapshot.source.retrievedAt,
			},
			bytes: snapshot.bytes,
		};
	}
}
