#!/usr/bin/env node
/**
 * Makes one private table of offshore leases with the bid that won each of them, as the Bureau of Ocean Energy
 * Management (BOEM) publishes it. An investment owner can then see what others paid beside the supplied price.
 *
 * The data is fetched live through the connector runtime. A published bid is context: it is no value of an asset, and
 * nobody here has judged whether a lease is comparable.
 */
import { pathToFileURL } from "node:url";
import { fixedWidthTable, publicTableRuntime } from "@shaleyeah/connectors/geology";
import { importPublishedTable, runSourceImport, type SourceImportOptions } from "@shaleyeah/sdk";

/** The file has no column names. This is the part of BOEM's published layout that an investment owner can use:
 * https://www.data.boem.gov/Main/HtmlPage.aspx?page=leaseData */
const LEASE_DATA = fixedWidthTable({
	LEASE_NUMBER: [1, 7],
	SALE_NUMBER: [17, 7],
	LEASE_EFFECTIVE_DATE: [51, 8],
	PRIMARY_TERM: [59, 2],
	LEASE_EXPIRATION_DATE: [61, 8],
	ROYALTY_RATE: [74, 10],
	INITIAL_AREA: [87, 14],
	CURRENT_AREA: [101, 14],
	RENT_PER_UNIT: [115, 8],
	BID_AMOUNT: [123, 13],
	BID_PER_UNIT: [136, 13],
	MINIMUM_WATER_DEPTH: [150, 5],
	MAXIMUM_WATER_DEPTH: [155, 5],
	AREA_MEASURE: [160, 1],
	PLANNING_AREA: [161, 3],
	LEASE_STATUS: [171, 6],
	AREA_CODE: [289, 2],
	BLOCK_NUMBER: [293, 6],
});

/** Returns the entry for `sources` in the connector configuration of `DECISION_CONFIG_FILE`. */
export const importPublicData = (file: string, options: SourceImportOptions = {}) =>
	importPublishedTable(file, {
		...options,
		producer: "decision-import",
		createRuntime: (configuration, hooks) => publicTableRuntime(configuration, hooks, [LEASE_DATA.format]),
		files: { format: "delimited", read: LEASE_DATA.read },
	});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("DECISION", importPublicData);
