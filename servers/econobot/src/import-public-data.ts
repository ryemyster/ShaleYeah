#!/usr/bin/env node
/**
 * Makes one private table from data that a government publishes: spot prices of EIA, or chosen rows of
 * a CSV table such as ONRR's federal sales and royalties.
 *
 * The data is fetched live through the connector runtime. It says what happened. Which prices, costs
 * and terms a scenario assumes stays the operator's decision.
 */
import { pathToFileURL } from "node:url";
import { createConnectorRuntime, csvFormat, httpsTransport, jsonFormat, staticKeyAuth } from "@shaleyeah/connectors";
import { openSourceImport, runSourceImport, type SourceImportOptions, sourceImportFields } from "@shaleyeah/sdk";
import { z } from "zod";
import { collectPrices, priceSelectionSchema } from "./eia-prices.js";
import { deny } from "./import-error.js";
import { collectTable, tableSelectionSchema } from "./public-table.js";
import { economicRefSchema } from "./scenario-service.js";

const schema = z
	.object({
		...sourceImportFields,
		outputId: economicRefSchema.shape.id,
		outputFile: z.string().min(1).max(4096),
		selection: z.discriminatedUnion("kind", [priceSelectionSchema, tableSelectionSchema]),
	})
	.strict();
type Selection = z.infer<typeof schema>["selection"];

/** What reads the source, the format it has, and the units that each source must declare. */
function reader(selection: Selection, now: Date) {
	if (selection.kind === "csv-table") {
		const table = collectTable(selection);
		return { ...table, format: "csv", declared: table.units };
	}
	const prices = collectPrices(selection);
	const unit = `${selection.currency}/${selection.unit}`;
	return {
		read: prices.read,
		finish: () => prices.table(now),
		units: [{ field: "price", unit, origin: "operator-declared" as const }],
		format: "json",
		declared: [{ field: "response.data.value", unit: selection.reportedUnit }],
	};
}

/** Returns the entry for `sources` in the connector configuration of `ECONOBOT_CONFIG_FILE`. */
export async function importPublicData(file: string, options: SourceImportOptions = {}) {
	const { settings, connector, fetch, save } = await openSourceImport(file, {
		...options,
		producer: "econobot-import",
		schema,
		output: ({ outputId, outputFile }) => ({ id: outputId, file: outputFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				authProviders: [staticKeyAuth],
				formats: [jsonFormat, csvFormat],
			}),
	});
	const { read, finish, units, format, declared } = reader(settings.selection, options.clock?.() ?? new Date());
	for (const source of connector.sources) {
		const states = (wanted: { field: string; unit: string }) =>
			source.units.some(({ field, unit }) => field === wanted.field && unit === wanted.unit);
		if (source.format !== format || !declared.every(states)) deny("unit_mismatch");
	}
	for (const { evidence } of connector.sources) {
		const { bytes, artifact } = await fetch(evidence.id);
		read(bytes, artifact.evidence.asOf);
	}
	return save({ text: finish(), format: "csv", units });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("ECONOBOT", importPublicData);
