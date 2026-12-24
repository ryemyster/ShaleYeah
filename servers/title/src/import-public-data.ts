#!/usr/bin/env node
/**
 * Makes one private table of ownership records that an agency publishes, such as the owners of an offshore
 * lease. A reviewer can then compare it with the chain that the instruments give.
 *
 * The data is fetched live through the connector runtime. An agency's list is no instrument: it changes no
 * share, closes no gap in a chain and clears no title.
 */
import { pathToFileURL } from "node:url";
import { createConnectorRuntime, httpsTransport, staticKeyAuth } from "@shaleyeah/connectors";
import { delimitedFormat, readTableRows } from "@shaleyeah/connectors/geology";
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
import { titleRefSchema } from "./title-packet.js";

const schema = z
	.object({
		...sourceImportFields,
		outputId: titleRefSchema.shape.id,
		outputFile: z.string().min(1).max(4096),
		selection: tableSelectionSchema,
	})
	.strict();

/** A text table, or the tables in a zip archive. */
function readPublishedTable(bytes: Uint8Array) {
	const rows: Record<string, string>[] = [];
	readTableRows(bytes, (row) => rows.push(row));
	return { header: Object.keys(rows[0] ?? {}), rows };
}

/** Returns the entry for `sources` in the connector configuration of `TITLE_CONFIG_FILE`. */
export async function importPublicData(file: string, options: SourceImportOptions = {}) {
	const opened = await openSourceImport(file, {
		...options,
		producer: "title-import",
		schema,
		output: ({ outputId, outputFile }) => ({ id: outputId, file: outputFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				authProviders: [staticKeyAuth],
				formats: [delimitedFormat],
			}),
	});
	// BOEM publishes some owners more than once. Counted twice, their shares would add up to 200%.
	const files = { format: "delimited", read: readPublishedTable, dropRepeatedRows: true };
	return importTable(opened, collectTable(opened.settings.selection, files));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("TITLE", importPublicData);
