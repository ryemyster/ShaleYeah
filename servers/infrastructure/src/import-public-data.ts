#!/usr/bin/env node
/**
 * Makes one private table of pipelines that an agency publishes, such as the segments around an offshore block. A
 * planner can then see what exists beside the supplied options.
 *
 * The data is fetched live through the connector runtime. A published pipeline is context: it shows no available
 * capacity, no access, no right of way and no price.
 */
import { pathToFileURL } from "node:url";
import { publicTableRuntime, readPublishedTable } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** Returns the entry for `sources` in the connector configuration of `INFRASTRUCTURE_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "infrastructure-import",
		createRuntime: publicTableRuntime,
		files: { format: "delimited", read: readPublishedTable },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("INFRASTRUCTURE", importPublicData);
