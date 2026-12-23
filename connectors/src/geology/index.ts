/**
 * Readers for the open and government formats that geological data is published in (#852). A host
 * installs them next to `standardFormats`. Access is a separate import: `@shaleyeah/connectors/access`.
 */
import type { SourceFormatProfile } from "../plugins.js";
import { dlisFormat } from "./dlis.js";
import { feedFormat } from "./feed.js";
import { geopackageFormat } from "./geopackage.js";
import { geojsonFormat, kmlFormat } from "./maps.js";
import { segyFormat } from "./segy.js";
import { shapefileFormat } from "./shapefile.js";
import { delimitedFormat, readTableRows, xlsxFormat } from "./tables.js";
import { witsmlFormat } from "./witsml.js";

export {
	delimitedFormat,
	dlisFormat,
	feedFormat,
	geojsonFormat,
	geopackageFormat,
	kmlFormat,
	readTableRows,
	segyFormat,
	shapefileFormat,
	witsmlFormat,
	xlsxFormat,
};
export const geologyFormats: readonly SourceFormatProfile[] = [
	delimitedFormat,
	xlsxFormat,
	geojsonFormat,
	shapefileFormat,
	geopackageFormat,
	kmlFormat,
	feedFormat,
	dlisFormat,
	witsmlFormat,
	segyFormat,
];
