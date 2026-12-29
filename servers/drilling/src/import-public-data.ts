#!/usr/bin/env node
/**
 * Makes one private table of wells that an agency publishes, such as the offset wells around an offshore block. An
 * engineer can then compare the supplied offsets with depths and dates that were really reached.
 *
 * The data is fetched live through the connector runtime. A published well is an observation of another well: it
 * changes no design, cost, duration or hazard.
 */
import { pathToFileURL } from "node:url";
import { publicTableRuntime, readPublishedTable } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** Returns the entry for `sources` in the connector configuration of `DRILLING_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "drilling-import",
		createRuntime: publicTableRuntime,
		files: { format: "delimited", read: readPublishedTable },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("DRILLING", importPublicData);
