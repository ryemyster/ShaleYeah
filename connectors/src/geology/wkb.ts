/** OGC well-known binary, read only for the type and outer box of a shape. */
import { boundsOf, invalid } from "./dataset.js";

const TYPES = [
	"",
	"Point",
	"LineString",
	"Polygon",
	"MultiPoint",
	"MultiLineString",
	"MultiPolygon",
	"GeometryCollection",
];
const MAX_NESTING = 8;

class Reader {
	private at = 0;
	private little = true;
	constructor(private readonly bytes: Buffer) {}

	private count(): number {
		const value = this.little ? this.bytes.readUInt32LE(this.at) : this.bytes.readUInt32BE(this.at);
		this.at += 4;
		return value;
	}
	private *points(size: number, count: number): Generator<[number, number]> {
		if (this.at + count * size * 8 > this.bytes.length) invalid("a shape is cut short");
		for (let index = 0; index < count; index++) {
			const read = (at: number) => (this.little ? this.bytes.readDoubleLE(at) : this.bytes.readDoubleBE(at));
			const [x, y] = [read(this.at), read(this.at + 8)];
			this.at += size * 8;
			// An empty point is written as "not a number".
			if (!(Number.isNaN(x) && Number.isNaN(y))) yield [x, y];
		}
	}
	/** The type's thousands add a height (1), a measure (2) or both (3). */
	private header(): { type: number; size: number } {
		this.little = this.bytes[this.at++] === 1;
		const code = this.count();
		const [type, extra] = [code % 1000, Math.floor(code / 1000)];
		if (!TYPES[type] || extra > 3) invalid("a shape has an unknown type");
		return { type, size: extra === 0 ? 2 : extra === 3 ? 4 : 3 };
	}
	*shape(level = 0): Generator<[number, number], string> {
		const { type, size } = this.header();
		if (level > MAX_NESTING) invalid("a shape is nested too deeply");
		if (type === 1) yield* this.points(size, 1);
		else if (type === 2) yield* this.points(size, this.count());
		else
			for (let left = this.count(); left > 0; left--)
				if (type === 3) yield* this.points(size, this.count());
				else yield* this.shape(level + 1);
		return TYPES[type];
	}
}

export function shapeOf(bytes: Buffer): { type: string | null; bounds?: number[] } {
	let type: string | null = null;
	const reader = new Reader(bytes).shape();
	const bounds = boundsOf(
		(function* () {
			type = yield* reader;
		})(),
	);
	return { type, bounds };
}
