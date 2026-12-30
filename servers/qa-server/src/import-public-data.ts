#!/usr/bin/env node
/**
 * Makes one private table of wells that an agency publishes, such as the wells of an offshore block. An approved
 * rule can then compare the operator's own list with what the agency has on record.
 *
 * The data is fetched live through the connector runtime. A difference is a question for the producing owner: the
 * agency's record can be the older or the wrong one.
 */
import { pathToFileURL } from "node:url";
import { publicTableRuntime, readPublishedTable } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** Returns the entry for `sources` in the connector configuration of `QA_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "qa-import",
		createRuntime: publicTableRuntime,
		// A depth that the agency does not have is a finding here, and no reason to leave the well out.
		files: { format: "delimited", read: readPublishedTable, keepUnreported: true },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("QA", importPublicData);
