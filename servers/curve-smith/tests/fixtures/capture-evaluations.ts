/** Explicit fixture freeze, never run by the test suite. References are authored from known synthetic parameters, not fitted outputs. */
import { mkdir, writeFile } from "node:fs/promises";
import { ProductionForecastService } from "../../src/forecast-service.js";
import { forecastFixture, ref, who } from "./forecast.js";

const controls = [
	{ name: "harmonic", qi: 100, decline: 0.1, b: 1, days: 365, product: "oil", unit: "year", fitUntil: 2 },
	{ name: "exponential", qi: 100, decline: 0.1, b: 0, days: 365, product: "oil", unit: "year", fitUntil: 2 },
	{ name: "hyperbolic", qi: 120, decline: 0.2, b: 0.5, days: 365, product: "oil", unit: "year", fitUntil: 2 },
	{ name: "monthly-gas", qi: 60, decline: 0.1, b: 1, days: 30, product: "gas", unit: "month", fitUntil: 2 },
	{ name: "insufficient", qi: 100, decline: 0.1, b: 1, days: 365, product: "oil", unit: "year", fitUntil: 1 },
	{ name: "cutoff", qi: 100, decline: 0.1, b: 1, days: 365, product: "oil", unit: "year", fitUntil: 2, cutoff: 80 },
	{
		name: "initial-cutoff",
		qi: 100,
		decline: 0.1,
		b: 1,
		days: 365,
		product: "oil",
		unit: "year",
		fitUntil: 2,
		cutoff: 110,
	},
	{ name: "no-holdout", qi: 100, decline: 0.1, b: 1, days: 365, product: "oil", unit: "year", fitUntil: 4 },
] as const;
const observed: Record<string, unknown> = {},
	references: Record<string, unknown> = {};
for (const c of controls) {
	const f = forecastFixture();
	Object.assign(f.history, {
		product: c.product,
		rateUnit: c.product === "oil" ? "bbl/day" : "Mcf/day",
		timeBasis: { unit: c.unit, daysPerUnit: c.days },
	});
	const origin = c.unit === "month" ? "2025-10-03T00:00:00Z" : "2023-01-01T00:00:00Z";
	f.history.wells[0].origin = origin;
	f.history.wells[0].observations = [0, 1, 2, 3].map((t) => ({
		elapsedTime: t,
		observedAt: new Date(Date.parse(origin) + t * c.days * 86400000).toISOString(),
		rate: c.b === 0 ? c.qi * Math.exp(-c.decline * t) : c.qi / (1 + c.b * c.decline * t) ** (1 / c.b),
		operation: "producing",
	}));
	Object.assign(f.basis, { product: f.history.product, rateUnit: f.history.rateUnit, timeBasis: f.history.timeBasis });
	f.assumptions.forecasts = [
		{
			...f.assumptions.forecasts[0],
			bFactor: c.b,
			fitUntil: c.fitUntil,
			economicLimitRate: "cutoff" in c ? c.cutoff : 0,
		},
	];
	for (const [key, value] of [
		["history", f.history],
		["basis", f.basis],
		["assumptions", f.assumptions],
	] as const)
		f.texts.set(key, JSON.stringify(value));
	f.bind();
	const packet = await f.service.draft(ref, ["base"], "r1", who);
	observed[c.name] = {
		work: packet.work,
		forecast: packet.forecast,
		sourceArtifacts: packet.sourceArtifacts,
		evaluatedAt: "2026-01-02T12:00:00Z",
	};
	references[c.name] = {
		id: "base",
		revision: "r1",
		product: c.product,
		rateUnit: f.history.rateUnit,
		timeBasis: f.history.timeBasis,
		formation: f.history.formation,
		definition: f.assumptions.forecasts[0],
		wells: [
			{
				wellRef: f.history.wells[0].wellRef,
				initialRate: c.qi,
				nominalDecline: c.decline,
				origin,
				observations: f.history.wells[0].observations.map(({ elapsedTime, rate }) => ({ elapsedTime, rate })),
			},
		],
		expectedFitAvailable: c.fitUntil >= 2,
	};
}
/** Monthly volumes of a known decline: each month holds its middle rate for every producing day. The
 * expected answers come from qi, decline and the list below, never from the server. */
const MONTHS = 24;
const middle = (index: number) => (Date.UTC(2024, index, 1) + Date.UTC(2024, index + 1, 1)) / 2;
const monthly = { qi: 120, decline: 0.6, b: 0 };
for (const [name, unusable] of [
	["monthly-volumes", {}],
	["monthly-shut-in", { 8: "shut_in", 9: "shut_in", 10: "too_few_producing_days", 15: "not_reported" }],
] as [string, Record<number, string>][]) {
	const f = forecastFixture();
	const { wellRef } = f.history.wells[0];
	const time = (index: number) => (middle(index) - middle(0)) / 86_400_000 / 365;
	const rate = (index: number) => monthly.qi * Math.exp(-monthly.decline * time(index));
	const periods = Array.from({ length: MONTHS }, (_, index) => {
		const days = new Date(Date.UTC(2024, index + 1, 0)).getUTCDate();
		const month = new Date(Date.UTC(2024, index, 1)).toISOString().slice(0, 7);
		if (unusable[index] === "shut_in") return { month, volume: 0, daysProduced: 0 };
		// A partial month has a rate that does not belong to the decline, so using it would show.
		if (unusable[index] === "too_few_producing_days") return { month, volume: 4 * 500, daysProduced: 4 };
		return { month, volume: rate(index) * days, daysProduced: days };
	}).filter((_, index) => unusable[index] !== "not_reported");
	const { version: _version, observationKind: _kind, wells: _wells, ...shared } = f.history;
	const history = {
		...shared,
		version: "0.2.0",
		observationKind: "period-volume",
		volumeUnit: "bbl",
		derivedFrom: [
			{
				source: { id: "source.synthetic", revision: "r1", uri: "urn:test:synthetic", asOf: "2026-01-01T00:00:00Z" },
				sha256: "a".repeat(64),
				layout: { id: "synthetic", revision: "r1" },
			},
		],
		wells: [{ wellRef, evidenceKind: "synthetic", periods, superseded: [] }],
	};
	const definition = {
		...f.assumptions.forecasts[0],
		bFactor: monthly.b,
		fitUntil: 1.5,
		minimumTrainingObservations: 12,
	};
	const periodBasis = {
		method: "volume-per-producing-day",
		position: "middle-of-month",
		minimumDaysProduced: 10,
		maximumExcludedMonths: 4,
	};
	f.texts.set("history", JSON.stringify(history));
	f.texts.set("basis", JSON.stringify({ ...f.basis, periodBasis }));
	f.texts.set("assumptions", JSON.stringify({ ...f.assumptions, forecasts: [definition] }));
	f.setUnits([{ field: "wells.periods.volume", unit: "bbl", origin: "operator-declared" }]);
	f.bind();
	const service = new ProductionForecastService({ ...f.options, maxObservationAgeSeconds: 60 * 86400 });
	const packet = await service.draft(ref, ["base"], "r1", who);
	observed[name] = {
		work: packet.work,
		forecast: packet.forecast,
		sourceArtifacts: packet.sourceArtifacts,
		evaluatedAt: "2026-01-02T12:00:00Z",
	};
	references[name] = {
		id: "base",
		revision: "r1",
		product: "oil",
		rateUnit: "bbl/day",
		timeBasis: f.history.timeBasis,
		formation: f.history.formation,
		definition,
		wells: [
			{
				wellRef,
				initialRate: monthly.qi,
				nominalDecline: monthly.decline,
				origin: new Date(middle(0)).toISOString(),
				observations: Array.from({ length: MONTHS }, (_, index) => index)
					.filter((index) => !unusable[index])
					.map((index) => ({ elapsedTime: time(index), rate: rate(index) })),
				excluded: Object.entries(unusable).map(([index, reason]) => ({
					month: new Date(Date.UTC(2024, Number(index), 1)).toISOString().slice(0, 7),
					reason,
				})),
			},
		],
		expectedFitAvailable: true,
	};
}

const target = new URL("../../../../agents/reservoir-engineer/tests/eval/fixtures/", import.meta.url);
await mkdir(target, { recursive: true });
await writeFile(new URL("observed-forecasts.json", target), `${JSON.stringify(observed, null, 2)}\n`);
await writeFile(
	new URL("forecast-oracles.json", target),
	`${JSON.stringify(
		{
			version: "0.1.0",
			labelAuthority: "provisional-codex-research-review",
			reviewedAt: "2026-11-06T00:00:00Z",
			professionalAcceptance: false,
			sources: [
				"https://equinor.github.io/decline-curve-analysis/dca_report.html",
				"https://www.eia.gov/analysis/drilling/curve_analysis/2020/",
			],
			rationale:
				"Synthetic point-rate histories use independently declared qi, nominal D and fixed b. The installed verifier independently evaluates the rate equation, bisects cutoff and integrates with Simpson quadrature. The monthly cases state which months give no rate, and why, independently of the server. This does not implement EIA's monthly-total preprocessing or certify reserves, field accuracy or source rights.",
			references,
		},
		null,
		2,
	)}\n`,
);
