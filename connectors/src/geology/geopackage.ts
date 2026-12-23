/** GeoPackage (OGC 12-128): one SQLite database that holds map layers and tables. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { SourceUnit } from "@shaleyeah/contracts";
import type { Dataset, DatasetLayer } from "../plugins.js";
import { type Cell, datasetFormat, invalid, LayerBuilder } from "./dataset.js";
import { shapeOf } from "./wkb.js";

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

function cell(value: SQLOutputValue): Cell {
	if (typeof value !== "bigint") return value;
	const number = Number(value);
	return Number.isSafeInteger(number) ? number : String(value);
}

/** A shape is a short header, an optional box, and then OGC well-known binary. */
function geometry(value: Cell): { type: string | null; bounds?: number[] } {
	if (value === null) return { type: null };
	if (!(value instanceof Uint8Array)) return invalid("a shape is not binary");
	const blob = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
	if (blob.toString("latin1", 0, 2) !== "GP") invalid("a shape has no GeoPackage header");
	const flags = blob[3];
	if (flags & 0x10) return { type: null };
	const box = [0, 32, 48, 48, 64][(flags >> 1) & 7] ?? invalid("a shape has an unknown box");
	return shapeOf(blob.subarray(8 + box));
}

/** Only real tables are read. A view, a virtual table or a trigger could run something. */
function columnsOf(database: DatabaseSync, table: string): string[] {
	const found = database
		.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND lower(name)=lower(?)")
		.get(table);
	if (!/^CREATE TABLE\b/i.test(String(found?.sql))) invalid("a layer is not a plain table");
	return database
		.prepare("SELECT name FROM pragma_table_info(?)")
		.all(table)
		.map(({ name }) => String(name));
}

/** Null when the file marks the reference system as undefined, which GeoPackage allows. */
function referenceOf(database: DatabaseSync, id: SQLOutputValue): string | null {
	const found = database
		.prepare("SELECT organization, organization_coordsys_id AS code FROM gpkg_spatial_ref_sys WHERE srs_id=?")
		.get(id);
	if (!found) return invalid("a layer names an unknown reference system");
	return Number(found.code) > 0 ? `${String(found.organization).toUpperCase()}:${found.code}` : null;
}

function layerOf(database: DatabaseSync, table: string, units: readonly SourceUnit[]): DatasetLayer {
	const columns = columnsOf(database, table);
	const shape = database
		.prepare("SELECT column_name AS name, srs_id AS srs FROM gpkg_geometry_columns WHERE lower(table_name)=lower(?)")
		.get(table);
	const geometryColumn = shape && String(shape.name);
	const fields = columns.filter((name) => name !== geometryColumn);
	const layer = new LayerBuilder(table, fields);
	const rows = database.prepare(`SELECT ${columns.map(quoted).join(",")} FROM ${quoted(table)}`);
	rows.setReadBigInts(true);
	for (const row of rows.iterate()) {
		layer.add(fields.map((name) => [name, cell(row[name])] as const));
		if (!geometryColumn) continue;
		const { type, bounds } = geometry(cell(row[geometryColumn]));
		layer.locate(type, bounds);
	}
	return layer.finish(units, shape ? referenceOf(database, shape.srs) : undefined);
}

function contentsOf(database: DatabaseSync, units: readonly SourceUnit[]): Dataset {
	const contents = database
		.prepare("SELECT table_name AS name, data_type AS type FROM gpkg_contents ORDER BY table_name")
		.all()
		.map(({ name, type }) => ({ name: String(name), type: String(type) }));
	const isLayer = ({ type }: { type: string }) => type === "features" || type === "attributes";
	const layers = contents.filter(isLayer).map(({ name }) => layerOf(database, name, units));
	const notRead = contents.filter((item) => !isLayer(item)).map(({ name, type }) => `${name} (${type})`);
	return { kind: layers.some(({ positions }) => positions) ? "map" : "table", title: null, layers, notRead };
}

export const geopackageFormat = datasetFormat(
	"geopackage",
	{ id: "geopackage-map", version: "0.1.0" },
	(bytes, units) => {
		if (Buffer.from(bytes.subarray(0, 16)).toString("latin1") !== "SQLite format 3\0")
			invalid("this is not a GeoPackage");
		// SQLite opens files, not bytes, so it gets a private copy that is removed straight away.
		const directory = mkdtempSync(join(tmpdir(), "geopackage-"));
		try {
			const file = join(directory, "map.gpkg");
			writeFileSync(file, bytes, { mode: 0o600, flag: "wx" });
			const database = new DatabaseSync(file, { readOnly: true, allowExtension: false });
			try {
				database.exec("PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON; PRAGMA query_only=ON");
				return contentsOf(database, units);
			} finally {
				database.close();
			}
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	},
);
