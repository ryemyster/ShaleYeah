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
import {
	collectTable,
	type ImportReader,
	importTable,
	openSourceImport,
	runSourceImport,
	type SourceImportOptions,
	tableImportFields,
	tableOutput,
	tableSelectionSchema,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { collectPrices, priceSelectionSchema } from "./eia-prices.js";

const schema = z
	.object({
		...tableImportFields,
		selection: z.discriminatedUnion("kind", [priceSelectionSchema, tableSelectionSchema]),
	})
	.strict();
type Selection = z.infer<typeof schema>["selection"];

function readerOf(selection: Selection, now: Date): ImportReader {
	if (selection.kind === "csv-table") return collectTable(selection);
	const prices = collectPrices(selection);
	return {
		format: "json",
		declared: [{ field: "response.data.value", unit: selection.reportedUnit }],
		read: prices.read,
		finish: () => prices.table(now),
		units: [{ field: "price", unit: `${selection.currency}/${selection.unit}`, origin: "operator-declared" }],
	};
}

/** Returns the entry for `sources` in the connector configuration of `ECONOBOT_CONFIG_FILE`. */
export async function importPublicData(file: string, options: SourceImportOptions = {}) {
	const opened = await openSourceImport(file, {
		...options,
		producer: "econobot-import",
		schema,
		output: tableOutput,
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				authProviders: [staticKeyAuth],
				formats: [jsonFormat, csvFormat],
			}),
	});
	return importTable(opened, readerOf(opened.settings.selection, options.clock?.() ?? new Date()));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("ECONOBOT", importPublicData);
