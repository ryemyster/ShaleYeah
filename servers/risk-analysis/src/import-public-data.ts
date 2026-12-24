#!/usr/bin/env node
/**
 * Makes one private table of past events from data that an agency publishes as CSV, such as the earthquakes
 * near an asset. The risk register can then name it as evidence.
 *
 * The data is fetched live through the connector runtime. It says what happened. How likely a risk is, how
 * severe it is and which loss is acceptable stay the risk owner's decisions.
 */
import { pathToFileURL } from "node:url";
import { createConnectorRuntime, csvFormat, httpsTransport, staticKeyAuth } from "@shaleyeah/connectors";
import {
	collectTable,
	importTable,
	openSourceImport,
	runSourceImport,
	type SourceImportOptions,
	sourceImportFields,
	tableSelectionSchema,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { riskRefSchema } from "./joint-scenarios.js";

const schema = z
	.object({
		...sourceImportFields,
		outputId: riskRefSchema.shape.id,
		outputFile: z.string().min(1).max(4096),
		selection: tableSelectionSchema,
	})
	.strict();

/** Returns the entry for `sources` in the connector configuration of `RISK_ANALYSIS_CONFIG_FILE`. */
export async function importPublicData(file: string, options: SourceImportOptions = {}) {
	const opened = await openSourceImport(file, {
		...options,
		producer: "risk-analysis-import",
		schema,
		output: ({ outputId, outputFile }) => ({ id: outputId, file: outputFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				authProviders: [staticKeyAuth],
				formats: [csvFormat],
			}),
	});
	return importTable(opened, collectTable(opened.settings.selection));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("RISK_ANALYSIS", importPublicData);
