/**
 * Atom (RFC 4287) and RSS 2.0, with positions from GeoRSS or the W3C `geo` names. Agencies use them
 * to say that something is new. A feed changes all the time, so what is read here is one saved copy.
 */
import { boundsOf, type Cell, datasetFormat, invalid, LayerBuilder } from "./dataset.js";
import { LONGITUDE_LATITUDE } from "./maps.js";
import { type XmlEvent, xmlEventsOf } from "./xml.js";

const FIELDS = new Set([
	"title",
	"link",
	"id",
	"guid",
	"updated",
	"published",
	"pubDate",
	"summary",
	"description",
	"category",
]);
const ROOTS = ["feed", "rss", "RDF"];
const POSITIONS: Record<string, string> = {
	point: "Point",
	pos: "Point",
	line: "LineString",
	polygon: "Polygon",
	posList: "LineString",
	box: "Polygon",
};

/** GeoRSS writes latitude first; this turns it into longitude, latitude. */
function pairs(text: string): [number, number][] {
	const numbers = text
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	if (numbers.length < 2 || numbers.length % 2) invalid("a position is incomplete");
	return Array.from({ length: numbers.length / 2 }, (_, index) => [numbers[index * 2 + 1], numbers[index * 2]]);
}

class Entry {
	private readonly fields = new Map<string, string>();
	private shape: string | null = null;
	private positions: [number, number][] = [];
	private readonly w3c: Record<string, string> = {};
	private depth = 0;

	open(): void {
		this.depth++;
	}
	close({ name, text, attributes }: XmlEvent): void {
		this.depth--;
		if (name in POSITIONS) [this.shape, this.positions] = [POSITIONS[name], pairs(text)];
		else if (name === "lat" || name === "long") this.w3c[name] = text;
		// Only what belongs to the entry itself, not to its author or its source.
		else if (this.depth === 0 && FIELDS.has(name) && !this.fields.has(name))
			this.fields.set(name, text.trim() || attributes.href || attributes.term || "");
	}
	addTo(layer: LayerBuilder): void {
		const { lat, long } = this.w3c;
		if (lat && long) [this.shape, this.positions] = ["Point", pairs(`${lat} ${long}`)];
		layer.add([...this.fields] as [string, Cell][]);
		layer.locate(this.shape, boundsOf(this.positions));
	}
}

export const feedFormat = datasetFormat("feed", { id: "news-feed", version: "0.1.0" }, (bytes, units) => {
	const layer = new LayerBuilder("entries");
	let entry: Entry | undefined;
	let title: string | null = null;
	for (const event of xmlEventsOf(bytes, ROOTS, "this is not an Atom or RSS feed")) {
		const boundary = event.name === "entry" || event.name === "item";
		if (boundary && event.type === "open") entry = new Entry();
		else if (boundary) {
			entry?.addTo(layer);
			entry = undefined;
		} else if (entry) entry[event.type](event);
		else if (event.type === "close" && event.name === "title") title ??= event.text.trim();
	}
	return { kind: "feed", title, layers: [layer.finish(units, LONGITUDE_LATITUDE)] };
});
