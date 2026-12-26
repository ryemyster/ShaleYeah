#!/usr/bin/env node
/**
 * Makes one private file of price series from data that the U.S. Energy Information Administration publishes. A
 * task cites it next to the operator's own series.
 *
 * The answers are fetched live through the connector runtime. They say what a market or a region paid on average.
 * What the operator was paid, and which prices a scenario assumes, stay the operator's statements.
 */
import { pathToFileURL } from "node:url";
import { createConnectorRuntime, httpsTransport, jsonFormat, staticKeyAuth } from "@shaleyeah/connectors";
import {
	collectEiaSeries,
	eiaSeriesName,
	openSourceImport,
	runSourceImport,
	type SourceImportOptions,
	stopImport,
	tableImportFields,
	tableOutput,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { marketSeriesSchema, publishedSeriesSchema, type Series } from "./market-scenario.js";

/** EIA's units as it writes them, and what they are called here. They are the same units, so no value changes. */
const UNITS = { "$/BBL": "USD/bbl", "$/MMBTU": "USD/MMBtu", "$/MCF": "USD/Mcf", "BTU/CF": "BTU/CF" } as const;
const { id, commodity, location, frequency } = marketSeriesSchema.shape.series.element.shape;
const keptSeries = z
	.object({
		id,
		eiaSeries: eiaSeriesName,
		reportedUnit: z.enum(["$/BBL", "$/MMBTU", "$/MCF", "BTU/CF"]),
		commodity,
		location,
		basis: z.enum(["spot-benchmark", "regional-average", "heat-content"]),
	})
	.strict();
const schema = z
	.object({
		...tableImportFields,
		/** For each source, which series its answer holds and what they are. */
		answers: z
			.array(
				z
					.object({
						source: id,
						frequency,
						/** How long ago the newest value of each series may have ended. */
						maxObservationAgeDays: z.number().int().min(1).max(3650),
						series: z.array(keptSeries).min(1).max(16),
					})
					.strict(),
			)
			.min(1)
			.max(16),
	})
	.strict();
type Settings = z.infer<typeof schema>;
type Unit = { field: string; unit: string };

const isUnique = (values: readonly string[]) => new Set(values).size === values.length;
/** Refuse a wrong configuration before anything is downloaded. */
function check({ answers }: Settings, sources: readonly { evidence: { id: string }; units: readonly Unit[] }[]): void {
	const kept = answers.flatMap(({ series }) => series);
	const complete = answers.length === sources.length && isUnique(answers.map(({ source }) => source));
	const labelled = kept.every((item) => (item.basis === "heat-content") === (item.reportedUnit === "BTU/CF"));
	if (!complete || !labelled || !isUnique(kept.map((item) => item.id))) stopImport("configuration");
	for (const { source, series } of answers) {
		const { units } = sources.find(({ evidence }) => evidence.id === source) ?? stopImport("configuration");
		const declares = (unit: string) => units.some((one) => one.field === "response.data.value" && one.unit === unit);
		if (!series.every(({ reportedUnit }) => declares(reportedUnit))) stopImport("unit_mismatch");
	}
}

/** Returns the entry for `sources` in the connector configuration of `MARKET_CONFIG_FILE`. */
export async function importPublicData(file: string, options: SourceImportOptions = {}) {
	const { settings, connector, fetch, save } = await openSourceImport(file, {
		...options,
		producer: "market-import",
		schema,
		output: tableOutput,
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				authProviders: [staticKeyAuth],
				formats: [jsonFormat],
			}),
	});
	check(settings, connector.sources);
	const now = options.clock?.() ?? new Date();
	const series: Series[] = [];
	for (const answer of settings.answers) {
		const { frequency, maxObservationAgeDays } = answer;
		const names = answer.series.map(({ eiaSeries: name, reportedUnit }) => ({ name, reportedUnit }));
		const values = collectEiaSeries({ series: names, frequency, maxObservationAgeDays });
		const { bytes, artifact } = await fetch(answer.source);
		values.read(bytes, artifact.evidence.asOf);
		const found = values.finish(now);
		for (const { eiaSeries, reportedUnit, ...described } of answer.series)
			series.push({
				...described,
				unit: UNITS[reportedUnit],
				frequency,
				retrievedAt: artifact.retrievedAt,
				// EIA does not say when it published a value.
				vintage: null,
				sourceUri: artifact.evidence.uri,
				heatContent: null,
				observations: (found.get(eiaSeries) ?? []).map(({ period, value }) => ({ period, value: Number(value) })),
			});
	}
	const kept = publishedSeriesSchema.safeParse({ version: "0.1.0", series });
	if (!kept.success) return stopImport("invalid_series");
	return save({ text: `${JSON.stringify(kept.data, null, "\t")}\n`, format: "json", units: [] });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("MARKET", importPublicData);
