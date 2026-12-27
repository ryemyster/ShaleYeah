#!/usr/bin/env node
/**
 * Makes one private table of permit records that an agency publishes, such as when offshore plans were received and
 * decided. An asset owner can then compare the supplied permit dates with how long decisions really took.
 *
 * The data is fetched live through the connector runtime. A published record is an observation of other projects: it
 * changes no duration, date or constraint of the plan.
 */
import { pathToFileURL } from "node:url";
import { publicTableRuntime, readPublishedTable } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** Returns the entry for `sources` in the connector configuration of `DEVELOPMENT_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "development-import",
		createRuntime: publicTableRuntime,
		files: { format: "delimited", read: readPublishedTable },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("DEVELOPMENT", importPublicData);
