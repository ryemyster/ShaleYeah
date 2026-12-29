#!/usr/bin/env node
/**
 * Makes one private table of ownership records that an agency publishes, such as the owners of an offshore
 * lease. A reviewer can then compare it with the chain that the instruments give.
 *
 * The data is fetched live through the connector runtime. An agency's list is no instrument: it changes no
 * share, closes no gap in a chain and clears no title.
 */
import { pathToFileURL } from "node:url";
import { publicTableRuntime, readPublishedTable } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** Returns the entry for `sources` in the connector configuration of `TITLE_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "title-import",
		createRuntime: publicTableRuntime,
		// BOEM publishes some owners more than once. Counted twice, their shares would add up to 200%.
		files: { format: "delimited", read: readPublishedTable, dropRepeatedRows: true },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("TITLE", importPublicData);
