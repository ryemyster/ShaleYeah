import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import type { PluggableConnectorConfiguration, SourceUnit } from "@shaleyeah/contracts";
import { accessFormat } from "../src/geology/access.js";
import { DatasetError } from "../src/geology/dataset.js";
import {
	delimitedFormat,
	feedFormat,
	fixedWidthTable,
	geojsonFormat,
	geologyFormats,
	geopackageFormat,
	kmlFormat,
	readPublishedTable,
	readTableRows,
	shapefileFormat,
	xlsxFormat,
} from "../src/geology/index.js";
import { unzip } from "../src/geology/zip.js";
import {
	createConnectorRuntime,
	type Dataset,
	type DatasetLayer,
	operatorFileTransport,
	type SourceAccessError,
	type SourceAuditEvent,
	standardFormats,
} from "../src/index.js";
import { described, refused, sample } from "./support/geology.js";
import { zip } from "./support/zip.js";

const work = realpathSync(mkdtempSync(join(tmpdir(), "geology-test-")));
after(() => rmSync(work, { recursive: true, force: true }));
const layerOf = (dataset: Dataset, name: string): DatasetLayer =>
	dataset.layers.find((layer) => layer.name === name) ?? assert.fail(`no layer ${name}`);
const fieldOf = (layer: DatasetLayer, name: string) =>
	layer.fields.find((field) => field.name === name) ?? assert.fail(`no field ${name}`);

interface Expected {
	rows: number;
	fields: string[];
	crs: string | null;
	extent: number[] | null;
	shapes: Record<string, number> | null;
	missing: Record<string, number>;
	numbers: Record<string, [number, number, number]>;
}
const expected: Record<string, Record<string, Expected>> = JSON.parse(sample("expected.json").toString());
const near = (actual: number, wanted: number) =>
	assert.ok(Math.abs(actual - wanted) < 1e-6, `${actual} is not ${wanted}`);

/** What GDAL read back from the same file: rows, fields, gaps, ranges and coverage. */
function agrees(layer: DatasetLayer, gdal: Expected) {
	assert.equal(layer.rows, gdal.rows);
	assert.deepEqual(
		layer.fields.map(({ name }) => name).filter((name) => gdal.fields.includes(name)),
		gdal.fields,
	);
	for (const [name, missing] of Object.entries(gdal.missing)) assert.equal(fieldOf(layer, name).missing, missing, name);
	for (const [name, [min, max, mean]] of Object.entries(gdal.numbers)) {
		const { statistics } = fieldOf(layer, name);
		assert.ok(statistics, `${name} is a number`);
		near(statistics.min, min);
		near(statistics.max, max);
		near(statistics.mean, mean);
	}
	const { extent } = layer.positions ?? {};
	assert.equal(Boolean(extent), Boolean(gdal.extent));
	if (extent && gdal.extent)
		[extent.minX, extent.minY, extent.maxX, extent.maxY].forEach((edge, index) => {
			near(edge, (gdal.extent as number[])[index]);
		});
}

test("GeoPackage layers and tables agree with GDAL", () => {
	const map = described(geopackageFormat, sample("field.gpkg"));
	assert.equal(map.kind, "map");
	for (const [name, gdal] of Object.entries(expected["field.gpkg"])) {
		const layer = layerOf(map, name);
		agrees(layer, gdal);
		assert.equal(layer.positions?.crs ?? null, gdal.crs);
		if (gdal.shapes) assert.deepEqual(layer.positions?.geometries, gdal.shapes);
	}
	assert.equal(layerOf(map, "wells").positions?.empty, 1, "a well without a position is counted");
	assert.ok(!readdirSync(tmpdir()).some((name) => name.startsWith("geopackage-")), "the private copy is removed");
});

test("shapefiles agree with GDAL, and extra files are named", () => {
	const map = described(shapefileFormat, sample("field-shapefiles.zip"));
	for (const [name, gdal] of Object.entries(expected["field-shapefiles.zip"])) agrees(layerOf(map, name), gdal);
	const wells = layerOf(map, "wells");
	assert.equal(wells.positions?.crs, "WGS_1984_UTM_Zone_13N");
	assert.deepEqual(wells.positions?.geometries, { Point: 3 });
	assert.equal(wells.sample[0].operator, "Müller Test Co");
	assert.equal(wells.sample[0].well_id, "00101", "an ID keeps its zeros");
	assert.equal(fieldOf(layerOf(map, "units"), "thick_m").type, "number");
	assert.deepEqual(map.notRead, ["field/readme.md"]);
});

test("GeoJSON, KML and KMZ agree with GDAL and use longitude, latitude", () => {
	for (const [profile, name] of [
		[geojsonFormat, "wells.geojson"],
		[kmlFormat, "wells.kml"],
	] as const) {
		const [layer] = described(profile, sample(name)).layers;
		agrees(layer, expected[name].wells);
		assert.equal(layer.positions?.crs, "OGC:CRS84");
		assert.equal(layer.positions?.empty, 1);
	}
	const kmz = described(kmlFormat, sample("wells.kmz"));
	assert.deepEqual(kmz.layers, described(kmlFormat, sample("wells.kml")).layers);
	assert.deepEqual(kmz.notRead, ["files/icon.png"]);
});

test("feeds give entries with positions, from RSS and from Atom", () => {
	const rss = described(feedFormat, sample("wells-feed.rss"));
	agrees(rss.layers[0], { ...expected["wells-feed.rss"].wells, fields: ["title"], missing: { title: 0 } });
	assert.deepEqual([rss.kind, rss.title], ["feed", "title"]);
	const atom = described(
		feedFormat,
		`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:georss="http://www.georss.org/georss" xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#">
		<title>Example notices</title><updated>2026-01-01T00:00:00Z</updated>
		<entry><id>urn:example:1</id><title>New survey</title><link href="https://example.invalid/1"/><author><name>Someone</name><title>not this one</title></author><georss:polygon>40 -105 41 -105 41 -104 40 -105</georss:polygon></entry>
		<entry><id>urn:example:2</id><title>Notice</title><geo:long>-104.5</geo:long><geo:lat>42.5</geo:lat></entry>
		<entry><id>urn:example:3</id><title><![CDATA[Plain <b>text</b>]]></title></entry></feed>`,
	);
	const [entries] = atom.layers;
	assert.equal(atom.title, "Example notices");
	assert.deepEqual(entries.positions, {
		crs: "OGC:CRS84",
		geometries: { Polygon: 1, Point: 1 },
		empty: 1,
		extent: { minX: -105, minY: 40, maxX: -104, maxY: 42.5 },
	});
	const survey = { id: "urn:example:1", title: "New survey", link: "https://example.invalid/1" };
	assert.deepEqual(entries.sample[0], { ...survey, "(position)": "in the file" });
	assert.equal(entries.sample.filter((row) => row["(position)"] === "no position in the file").length, 1);
	assert.equal(entries.sample[2].title, "Plain <b>text</b>", "markup stays text");
});

test("Excel sheets give stored values, dates and gaps, and formulas are never run", () => {
	const book = described(xlsxFormat, sample("core.xlsx"), [
		{ field: "Depth", unit: "ft", origin: "operator-declared" },
	]);
	const core = layerOf(book, "Core analysis");
	assert.deepEqual(core.sample, [
		{ Sample: "S-1", Depth: 1501.5, Porosity: 0.182, Taken: "1974-05-02", Approved: true, Total: null },
		{ Sample: "S-2", Depth: 1502, Porosity: null, Taken: "1974-05-03", Approved: false, Total: null },
	]);
	assert.deepEqual(fieldOf(core, "Depth"), {
		name: "Depth",
		type: "number",
		unit: "ft",
		values: 2,
		missing: 0,
		statistics: { min: 1501.5, max: 1502, mean: 1501.75 },
	});
	assert.equal(fieldOf(core, "Total").type, "empty", "a formula without a stored result has no value");
	assert.equal(layerOf(book, "Tops").rows, 1);
	assert.deepEqual(book.notRead, ["Empty (no data rows)"]);
});

test("a table without separators is read by the published layout, and a cut line is refused", () => {
	const table = fixedWidthTable({ LEASE: [1, 6], BID: [8, 10], BLOCK: [19, 6] });
	const text = "G00001  450000.25    63 \r\nG00002              128A\r\n";
	assert.deepEqual(table.read(Buffer.from(text)), {
		header: ["LEASE", "BID", "BLOCK"],
		rows: [
			{ LEASE: "G00001", BID: "450000.25", BLOCK: "63" },
			{ LEASE: "G00002", BID: "", BLOCK: "128A" },
		],
	});
	const units: SourceUnit[] = [{ field: "BID", unit: "USD", origin: "operator-declared" }];
	const archive = zip({ name: "LEASES.DAT", content: text });
	const [layer] = described(table.format, archive, units).layers;
	assert.deepEqual([layer.name, layer.rows, fieldOf(layer, "BID").unit], ["LEASES", 2, "USD"]);
	assert.equal(table.read(archive, "LEASES").rows.length, 2);
	assert.throws(() => table.read(archive, "OTHER"), DatasetError);
	refused(table.format, "G00001  450000.25\n", /shorter than the declared columns/);
	refused(table.format, "\n", /needs data/);
});

test("agency text tables keep IDs, accept Windows text and name what they leave out", () => {
	const tables = described(delimitedFormat, sample("agency-tables.zip"));
	assert.deepEqual(layerOf(tables, "company").sample[1], { MMS_COMPANY_NUM: "00017", BUS_ASC_NAME: "Müller" });
	assert.equal(
		fieldOf(layerOf(tables, "company"), "MMS_COMPANY_NUM").type,
		"text",
		"12345 is an ID here, not an amount",
	);
	const bores = layerOf(tables, "bores");
	assert.deepEqual(bores.sample[0], { API: "0420133", TD: 9120 });
	assert.equal(fieldOf(bores, "TD").missing, 1);
	assert.deepEqual(tables.notRead, ["notes.pdf"]);
	const [quoted] = described(delimitedFormat, 'WELL,TOP,NOTE\n"1","Test "Chat"","said ""yes"""\n').layers;
	assert.deepEqual(quoted.sample, [{ WELL: 1, TOP: 'Test "Chat"', NOTE: 'said "yes"' }]);
	assert.throws(
		() => described(delimitedFormat, 'WELL,TOP\n"1","Test "A", or B"\n'),
		"a stray quote that moves a column",
	);
	const [alone] = described(delimitedFormat, "WELL\tTOP\nA\t10\nB\t-2.5e1\n").layers;
	assert.deepEqual(fieldOf(alone, "TOP").statistics, { min: -25, max: 10, mean: -7.5 });
});

test("Access databases give the values Jackcess reads, and a password is respected", () => {
	const files = unzip(sample("access-samples.zip"));
	const file = (name: string) => files.get(name) ?? assert.fail(name);
	const old = described(accessFormat, file("access-1997.mdb"));
	assert.deepEqual(old.layers.map(({ name, rows, fields }) => [name, rows, fields.length]).slice(0, 4), [
		["Table1", 2, 9],
		["Table2", 0, 89],
		["Table3", 0, 2],
		["Table4", 0, 2],
	]);
	assert.deepEqual(old.layers[0].sample[1], {
		A: "abcdefg",
		B: "hijklmnop",
		C: 2,
		D: 222,
		E: 333333333,
		F: 444.555,
		G: "1974-09-21",
		H: 3.5,
		I: true,
	});
	assert.deepEqual(described(accessFormat, file("access-2010.accdb")).layers[0].sample, [
		{ col1: "some data", col2: 1, col3: 0, col4: 0, col5: 4, col6: -1, col7: 1 },
	]);
	refused(accessFormat, file("access-2003-password.mdb"), /has a password/);
	assert.throws(() => described(accessFormat, "not a database"));
});

test("a declared unit must name a field that exists", () => {
	const unit = (field: string): SourceUnit => ({ field, unit: "m", origin: "operator-declared" });
	const layer = layerOf(described(geopackageFormat, sample("field.gpkg"), [unit("wells.depth_m")]), "wells");
	assert.equal(fieldOf(layer, "depth_m").unit, "m");
	refused(geopackageFormat, sample("field.gpkg"), /no such field/, [unit("wells.porosity")]);
	refused(geopackageFormat, sample("field.gpkg"), /no such field/, [{ ...unit("depth_m"), origin: "header" }]);
});

test("damaged and hostile archives are refused", () => {
	const table = { name: "a.csv", content: "A,B\n1,2\n" };
	assert.equal(described(delimitedFormat, zip(table)).layers[0].rows, 1);
	refused(delimitedFormat, zip({ ...table, name: "../a.csv" }), /leaves the archive/);
	refused(delimitedFormat, zip({ ...table, name: "/etc/a.csv" }), /leaves the archive/);
	refused(delimitedFormat, zip({ ...table, flags: 1 }), /encrypted/);
	refused(delimitedFormat, zip({ ...table, checksum: 1 }), /damaged/);
	refused(delimitedFormat, zip({ ...table, size: 0xfffffff0 }), /too large/);
	assert.throws(
		() => described(delimitedFormat, zip({ ...table, content: "A,B\n".repeat(100000), size: 100 })),
		"a bomb",
	);
	refused(delimitedFormat, zip(table, table), /damaged/);
	refused(delimitedFormat, zip({ name: "readme.pdf", content: "x" }), /no layers/);
	refused(delimitedFormat, Buffer.concat([zip(table).subarray(0, 40)]), /not a zip archive/);
	refused(
		delimitedFormat,
		zip(...Array.from({ length: 257 }, (_, i) => ({ name: `${i}.csv`, content: "A\n1" }))),
		/too many files/,
	);
});

test("XML that declares a document type or is damaged is refused", () => {
	const bomb = '<?xml version="1.0"?><!DOCTYPE kml [<!ENTITY a SYSTEM "file:///etc/passwd">]><kml>&a;</kml>';
	refused(kmlFormat, bomb, /document type/);
	refused(kmlFormat, "<kml><Placemark></kml>", /not well formed/);
	refused(kmlFormat, `${"<kml>".repeat(70)}`, /nested too deeply/);
	refused(kmlFormat, "<html/>", /not a KML/);
	refused(feedFormat, "<html/>", /not an Atom or RSS/);
	refused(feedFormat, "<feed><entry><point>12</point></entry></feed>", /incomplete/);
	const linked = described(
		kmlFormat,
		"<kml><NetworkLink><Link><href>https://example.invalid</href></Link></NetworkLink><Placemark><name>A</name><Point><coordinates>1,2,3</coordinates></Point></Placemark></kml>",
	);
	assert.deepEqual(linked.notRead, ["1 network link"], "a link is named and never followed");
});

test("KML reads custom data, several shapes and tracks", () => {
	const [layer] = described(
		kmlFormat,
		`<kml xmlns:gx="g"><Placemark><name>Track</name><ExtendedData><Data name="Depth"><value>12.5</value></Data></ExtendedData>
		<MultiGeometry><Point><coordinates>1,2</coordinates></Point><LineString><coordinates>3,4 5,6</coordinates></LineString></MultiGeometry></Placemark>
		<Placemark><gx:Track><gx:coord>7 8 0</gx:coord></gx:Track></Placemark></kml>`,
	).layers;
	assert.deepEqual(layer.sample[0], { name: "Track", Depth: 12.5 });
	assert.deepEqual(layer.positions?.geometries, { MultiGeometry: 1, Track: 1 });
	assert.deepEqual(layer.positions?.extent, { minX: 1, minY: 2, maxX: 7, maxY: 8 });
	refused(kmlFormat, "<kml><Placemark><Point><coordinates>1</coordinates></Point></Placemark></kml>", /not a number/);
});

test("GeoJSON covers every shape and an older reference system, and refuses other shapes", () => {
	const feature = (geometry: unknown, more = {}) => ({ type: "Feature", properties: null, geometry, ...more });
	const collection = {
		type: "FeatureCollection",
		name: "leases",
		crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::26713" } },
		features: [
			feature(
				{
					type: "Polygon",
					coordinates: [
						[
							[0, 0],
							[4, 0],
							[4, 3],
							[0, 0],
						],
					],
				},
				{ id: 7, properties: { tags: ["a"], open: true } },
			),
			feature({ type: "GeometryCollection", geometries: [{ type: "Point", coordinates: [9, 9, 100] }] }),
			feature({ type: "Point", coordinates: [] }),
		],
	};
	const map = described(geojsonFormat, JSON.stringify(collection));
	assert.equal(map.title, "leases");
	assert.deepEqual(map.layers[0].sample[0], { id: 7, tags: '["a"]', open: true, "(position)": "in the file" });
	assert.deepEqual(map.layers[0].positions, {
		crs: "urn:ogc:def:crs:EPSG::26713",
		geometries: { Polygon: 1, GeometryCollection: 1 },
		empty: 1,
		extent: { minX: 0, minY: 0, maxX: 9, maxY: 9 },
	});
	for (const bad of [
		{ type: "Topology" },
		feature({ type: "Circle" }),
		feature({ type: "Point", coordinates: "1,2" }),
		[],
	])
		assert.throws(() => described(geojsonFormat, JSON.stringify(bad)), DatasetError);
	refused(geojsonFormat, JSON.stringify({ ...collection, crs: { properties: {} } }), /no name/);
	const deep = `{"type":"Feature","properties":{},"geometry":{"type":"Polygon","coordinates":${"[".repeat(40)}1,2${"]".repeat(40)}}}`;
	refused(geojsonFormat, deep, /nested too deeply/);
});

/** Change one part of the sample archive and pack it again. */
function changed(name: string, edit: (content: Buffer) => Buffer | undefined): Buffer {
	const members = [...unzip(sample("field-shapefiles.zip"))]
		.map(([file, content]) => ({
			name: file,
			content: file === `field/${name}` ? edit(Buffer.from(content)) : content,
		}))
		.filter((member): member is { name: string; content: Buffer } => member.content !== undefined);
	return zip(...members);
}

test("damaged shapefiles are refused, and an unknown reference system stays unknown", () => {
	const at = (offset: number, value: number) => (content: Buffer) => {
		content[offset] = value;
		return content;
	};
	refused(shapefileFormat, changed("wells.shp", at(0, 1)), /not a \.shp/);
	refused(
		shapefileFormat,
		changed("wells.shp", (content) => content.subarray(0, -4)),
		/cut short/,
	);
	refused(shapefileFormat, changed("wells.shp", at(108, 9)), /unknown type/);
	refused(shapefileFormat, changed("wells.shp", at(107, 200)), /cut short/);
	refused(
		shapefileFormat,
		changed("wells.dbf", () => undefined),
		/\.dbf file is missing/,
	);
	refused(
		shapefileFormat,
		changed("wells.dbf", (content) => content.subarray(0, -40)),
		/cut short/,
	);
	refused(shapefileFormat, changed("wells.dbf", at(4, 3)), /more shapes than rows/);
	refused(shapefileFormat, changed("wells.dbf", at(43, 0x3f)), /unknown type/);
	const unknown = layerOf(
		described(
			shapefileFormat,
			changed("wells.prj", () => undefined),
		),
		"wells",
	);
	assert.equal(unknown.positions?.crs, null);
	const deleted = changed("wells.dbf", (content) => at(content.readUInt16LE(8), 0x2a)(content));
	assert.equal(layerOf(described(shapefileFormat, deleted), "wells").rows, 3, "a deleted row is left out");
	const older = changed("wells.cpg", () => Buffer.from("ANSI 1252"));
	assert.equal(layerOf(described(shapefileFormat, older), "wells").sample[0].operator, "MÃ¼ller Test Co");
});

/** Change the sample GeoPackage with SQL. */
function altered(sql: string): Buffer {
	const file = join(work, "altered.gpkg");
	writeFileSync(file, sample("field.gpkg"));
	const database = new DatabaseSync(file);
	// The sample's own triggers need functions that only GDAL has.
	for (const { name } of database.prepare("SELECT name FROM sqlite_schema WHERE type='trigger'").all())
		database.exec(`DROP TRIGGER "${name}"`);
	database.exec(`PRAGMA foreign_keys=OFF; ${sql}`);
	database.close();
	return readFileSync(file);
}

test("a GeoPackage can only offer plain tables, and what is left out is named", () => {
	const view = "DROP TABLE remarks; CREATE VIEW remarks AS SELECT 1 AS a";
	refused(geopackageFormat, altered(view), /not a plain table/);
	refused(geopackageFormat, altered("UPDATE gpkg_geometry_columns SET srs_id=1"), /unknown reference system/);
	refused(geopackageFormat, altered("UPDATE wells SET geom='text' WHERE fid=1"), /not binary/);
	refused(geopackageFormat, altered("UPDATE wells SET geom=x'0000000000' WHERE fid=1"), /no GeoPackage header/);
	refused(geopackageFormat, altered("UPDATE wells SET geom=x'475000010000000001010000' WHERE fid=1"), /./);
	const tiles = altered(
		"INSERT INTO gpkg_contents (table_name,data_type,identifier,srs_id) VALUES ('scan','tiles','scan',4326); UPDATE gpkg_geometry_columns SET srs_id=-1 WHERE table_name='wells'",
	);
	const map = described(geopackageFormat, tiles);
	assert.deepEqual(map.notRead, ["scan (tiles)"]);
	assert.equal(layerOf(map, "wells").positions?.crs, null, "the file says that its system is undefined");
	refused(geopackageFormat, "SQLite", /not a GeoPackage/);
	assert.throws(() =>
		described(geopackageFormat, Buffer.concat([Buffer.from("SQLite format 3\0"), Buffer.alloc(5000)])),
	);
});

test("tables without a usable header are refused", () => {
	for (const text of ["A,,C\n1,2,3\n", "A,B\n"]) refused(delimitedFormat, text, /needs a header row/);
	refused(delimitedFormat, "A,A\n1,2\n", /same name/);
	refused(
		delimitedFormat,
		`${Array.from({ length: 513 }, (_, i) => `F${i}`).join()}\n${"1,".repeat(512)}1\n`,
		/too many fields/,
	);
	assert.throws(() => described(delimitedFormat, "A,B\n1,2,3\n"), "a row with another length");
	refused(xlsxFormat, zip({ name: "a.txt", content: "x" }), /not an Excel workbook/);
});

test("the runtime describes a fetched file under the current grant, and nothing else", async () => {
	const records = JSON.parse(
		readFileSync(new URL("../../contracts/fixtures/data-connectors-0.2.0.json", import.meta.url), "utf8"),
	);
	const configuration: PluggableConnectorConfiguration = records.configuration;
	writeFileSync(join(work, "field.gpkg"), sample("field.gpkg"), { mode: 0o600 });
	writeFileSync(join(work, "table.csv"), "A\n1\n", { mode: 0o600 });
	const { manifest, grant, scope } = configuration;
	const entry = (id: string, path: string, format: "geopackage" | "csv") => ({
		...structuredClone(configuration.sources[0]),
		sourceKind: "operator-file" as const,
		format,
		locator: path,
		units: format === "csv" ? [] : [{ field: "wells.depth_m", unit: "m", origin: "operator-declared" as const }],
		evidence: {
			...configuration.sources[0].evidence,
			id,
			asOf: "1974-05-02T00:00:00Z",
			hash: {
				algorithm: "sha256" as const,
				value: createHash("sha256")
					.update(readFileSync(join(work, path)))
					.digest("hex"),
			},
		},
	});
	manifest.sourceKinds = ["operator-file"];
	manifest.formats = ["geopackage", "csv"];
	manifest.limits = { maxBytes: 1_000_000, maxAgeSeconds: 31_536_000, timeoutMs: 30_000 };
	configuration.transport = {
		ref: { id: operatorFileTransport.id, version: operatorFileTransport.version },
		settings: { workspaceRoot: work },
	};
	configuration.auth = null;
	configuration.sources = [
		entry("evidence.map", "field.gpkg", "geopackage"),
		entry("evidence.table", "table.csv", "csv"),
	];
	grant.sourceIds = ["evidence.map", "evidence.table"];
	const audit: SourceAuditEvent[] = [];
	const principal = {
		subjectId: grant.subjectId,
		customerId: scope.customerId,
		employeeId: scope.employeeId,
		scopes: [...manifest.requiredScopes, ...grant.requiredScopes],
	};
	const runtime = createConnectorRuntime(configuration, {
		transports: [operatorFileTransport],
		formats: [...standardFormats, ...geologyFormats],
		currentGrant: async () => structuredClone(grant),
		audit: async (event) => void audit.push(event),
		clock: () => new Date("1974-06-01T00:00:00Z"),
	});
	grant.expiresAt = "1975-01-01T00:00:00Z";
	const fetched = await runtime.fetch(runtime.request("evidence.map"), principal);
	assert.deepEqual([fetched.artifact.format, fetched.artifact.contractVersion], ["geopackage", "0.2.0"]);
	assert.deepEqual(fetched.artifact.parserRef, { id: "geopackage-map", version: "0.1.0" });
	const found = await runtime.describe(fetched, principal);
	assert.equal(fieldOf(layerOf(found, "wells"), "depth_m").unit, "m");

	const code = (wanted: string) => (error: unknown) => (error as SourceAccessError).code === wanted;
	await assert.rejects(
		runtime.describe({ ...fetched }, principal),
		code("invalid_contract"),
		"only what this runtime fetched",
	);
	const table = await runtime.fetch(runtime.request("evidence.table"), principal);
	await assert.rejects(runtime.describe(table, principal), code("unsupported_capability"));
	fetched.bytes[0] ^= 1;
	await assert.rejects(runtime.describe(fetched, principal), code("revision_mismatch"));
	grant.revoked = true;
	await assert.rejects(runtime.describe(table, principal), code("access_denied"));
	assert.equal(audit.at(-1)?.stage, "denied");
});

test("a table without a header row numbers its columns, and says so", () => {
	const text = '" 00016"," E002","202401","31"\n" 00016"," E002","202402","29"\n';
	const layer = described(delimitedFormat, text).layers[0];
	assert.deepEqual([layer.rows, layer.facts], [2, { header: "none: the first row holds numbers" }]);
	assert.deepEqual(
		layer.fields.map(({ name }) => name),
		["column_1", "column_2", "column_3", "column_4"],
	);
	assert.equal(layer.sample[0].column_1, "00016", "an ID keeps its zeros");
	assert.equal(described(delimitedFormat, "A,B\n1,2\n").layers[0].facts, undefined);
});

test("every row of a table can be read, alone or from an archive, exactly as it is written", () => {
	const rows: Record<string, string>[] = [];
	const csv = 'API,Formation,Oil\n05242,"DSND  ",1\n05299,JSND,\n';
	readTableRows(Buffer.from(csv), (row) => rows.push(row));
	const expected = [
		{ API: "05242", Formation: "DSND", Oil: "1" },
		{ API: "05299", Formation: "JSND", Oil: "" },
	];
	assert.deepEqual(rows, expected);
	rows.length = 0;
	readTableRows(zip({ name: "2024.csv", content: csv }, { name: "readme.pdf", content: "x" }), (row) => rows.push(row));
	assert.deepEqual(rows, expected);
	assert.throws(() => readTableRows(Buffer.from("A,B\n1,2,3\n"), () => {}));
	assert.throws(() => readTableRows(zip({ name: "readme.pdf", content: "x" }), () => {}), /no table/);
});

test("one table of an archive with different tables can be chosen, and another name is refused", () => {
	const archive = zip(
		{ name: "Plans/plans.txt", content: "PLAN,DATE\nN1,1/2/2024\n" },
		{ name: "Plans/sites.txt", content: "SITE\nA\n" },
	);
	assert.deepEqual(readPublishedTable(archive, "plans"), {
		header: ["PLAN", "DATE"],
		rows: [{ PLAN: "N1", DATE: "1/2/2024" }],
	});
	assert.throws(() => readPublishedTable(archive, "blocks"), /no such table/);
});
