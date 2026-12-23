/** Map files that are text: GeoJSON (RFC 7946), and KML or KMZ (OGC 12-007r2). */
import { boundsOf, type Cell, datasetFormat, decodeText, invalid, LayerBuilder, scalar } from "./dataset.js";
import { type XmlEvent, xmlEventsOf } from "./xml.js";
import { isZip, unzip } from "./zip.js";

/** Longitude, then latitude, on WGS 84. Both standards fix this, so it is not a guess. */
export const LONGITUDE_LATITUDE = "OGC:CRS84";
const SHAPES = new Set(["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"]);
const MAX_NESTING = 8;

type Members = Record<string, unknown>;
const members = (value: unknown): Members =>
	value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Members)
		: invalid("a GeoJSON object is missing");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : invalid("a GeoJSON list is missing"));

function* coordinates(value: unknown, level = 0): Generator<[number, number]> {
	const items = list(value);
	if (level > MAX_NESTING) invalid("positions are nested too deeply");
	const [x, y] = items;
	if (typeof x === "number" && typeof y === "number") yield [x, y];
	else for (const item of items) yield* coordinates(item, level + 1);
}

function* shapePositions(geometry: Members, level = 0): Generator<[number, number]> {
	if (geometry.type === "GeometryCollection" && level < MAX_NESTING)
		for (const part of list(geometry.geometries)) yield* shapePositions(members(part), level + 1);
	else if (SHAPES.has(String(geometry.type))) yield* coordinates(geometry.coordinates);
	else invalid("a shape has an unknown type");
}

const plain = (value: unknown): Cell =>
	value !== null && typeof value === "object" ? JSON.stringify(value) : (value as Cell);

/** Files from before RFC 7946 can name another reference system. It is reported, not converted. */
function namedReference(root: Members): string {
	if (root.crs === undefined || root.crs === null) return LONGITUDE_LATITUDE;
	const { name } = members(members(root.crs).properties);
	return typeof name === "string" ? name : invalid("the reference system has no name");
}

export const geojsonFormat = datasetFormat("geojson", { id: "geojson-map", version: "0.1.0" }, (bytes, units) => {
	const root = members(JSON.parse(decodeText(bytes).replace(/^\uFEFF/, "")));
	const features = root.type === "FeatureCollection" ? list(root.features) : [root];
	const layer = new LayerBuilder("features");
	for (const item of features) {
		const feature = members(item);
		if (feature.type !== "Feature") invalid("a GeoJSON map needs features");
		const { id, properties, geometry } = feature;
		const named = id === undefined ? [] : [["id", plain(id)] as const];
		layer.add([
			...named,
			...Object.entries(properties === null ? {} : members(properties)).map(([k, v]) => [k, plain(v)] as const),
		]);
		const shape = geometry === null ? null : members(geometry);
		layer.locate(shape && String(shape.type), shape ? boundsOf(shapePositions(shape)) : undefined);
	}
	const title = typeof root.name === "string" ? root.name : null;
	return { kind: "map", title, layers: [layer.finish(units, namedReference(root))] };
});

const KML_SHAPES = new Set(["Point", "LineString", "Polygon", "Track", "Model"]);

function kmlPositions(text: string): [number, number][] {
	return text
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map((tuple) => {
			const [x, y] = tuple.split(",").map((value) => (value === "" ? Number.NaN : Number(value)));
			return [x, y];
		});
}

/** One placemark while it is being read. */
class Placemark {
	readonly fields: [string, Cell][] = [];
	readonly shapes: string[] = [];
	readonly positions: [number, number][] = [];
	private data = "";
	private inShape = 0;

	open({ name, attributes }: XmlEvent): void {
		if (name === "Data") this.data = attributes.name ?? "";
		if (!KML_SHAPES.has(name)) return;
		this.shapes.push(name);
		this.inShape++;
	}
	close({ name, text, attributes }: XmlEvent): void {
		if (KML_SHAPES.has(name)) this.inShape--;
		else if (name === "coordinates") this.positions.push(...kmlPositions(text));
		else if (name === "coord") this.positions.push(...kmlPositions(text.trim().replace(/\s+/g, ",")));
		else if (name === "SimpleData" && attributes.name) this.fields.push([attributes.name, scalar(text)]);
		else if (name === "value" && this.data) this.fields.push([this.data, scalar(text)]);
		else if (!this.inShape && (name === "name" || name === "description")) this.fields.push([name, text.trim()]);
	}
	get shape(): string | null {
		return this.shapes.length > 1 ? "MultiGeometry" : (this.shapes[0] ?? null);
	}
}

/** KMZ is a zip archive, and its first KML file is the map. */
function kmlText(bytes: Uint8Array): { map: Uint8Array; others: string[] } {
	if (!isZip(bytes)) return { map: bytes, others: [] };
	const files = [...unzip(bytes)];
	const [name, map] = files.find(([file]) => /\.kml$/i.test(file)) ?? invalid("the archive holds no KML file");
	return { map, others: files.map(([file]) => file).filter((file) => file !== name) };
}

export const kmlFormat = datasetFormat("kml", { id: "kml-map", version: "0.1.0" }, (bytes, units) => {
	const { map, others } = kmlText(bytes);
	const layer = new LayerBuilder("placemarks");
	let place: Placemark | undefined;
	let links = 0;
	for (const event of xmlEventsOf(map, ["kml"], "this is not a KML file")) {
		const { type, name } = event;
		if (type === "open" && name === "Placemark") place = new Placemark();
		else if (type === "open" && name === "NetworkLink") links++;
		else if (type === "close" && name === "Placemark" && place) {
			layer.add(place.fields);
			layer.locate(place.shape, boundsOf(place.positions));
			place = undefined;
		} else place?.[type](event);
	}
	// A link points at another place on the network. It is never followed.
	if (links) others.push(`${links} network link${links > 1 ? "s" : ""}`);
	return { kind: "map", title: null, layers: [layer.finish(units, LONGITUDE_LATITUDE)], notRead: others };
});
