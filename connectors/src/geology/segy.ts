/**
 * SEG-Y seismic (SEG, revisions 0 to 2, big-endian). It reads the headers: where the traces are, how
 * they are numbered and how they were sampled. The recorded samples are counted and not looked at.
 */
import { type Cell, datasetFormat, invalid, LayerBuilder } from "./dataset.js";

const TEXT = 3200;
const HEADERS = 3600;
const TRACE_HEADER = 240;

/** Bytes per sample for each format code, and what the code means. */
const SAMPLES: Record<number, [number, string]> = {
	1: [4, "IBM float"],
	2: [4, "32-bit integer"],
	3: [2, "16-bit integer"],
	5: [4, "IEEE float"],
	6: [8, "64-bit float"],
	7: [3, "24-bit integer"],
	8: [1, "8-bit integer"],
	9: [8, "64-bit integer"],
	10: [4, "32-bit unsigned integer"],
	11: [2, "16-bit unsigned integer"],
	12: [8, "64-bit unsigned integer"],
	15: [3, "24-bit unsigned integer"],
	16: [1, "8-bit unsigned integer"],
};
const LENGTHS: Record<number, string> = { 1: "m", 2: "ft" };
/** What the coordinates are measured in. Code 1 means the survey's own length unit. */
const ANGLES: Record<number, string> = { 2: "arc seconds", 3: "degrees", 4: "degrees, minutes, seconds" };

/** Characters 0x40 to 0xff of EBCDIC code page 037. Everything below is a control character. */
const EBCDIC =
	" \u00a0âäàáãåçñ¢.<(+|&éêëèíîïìß!$*);¬-/ÂÄÀÁÃÅÇÑ¦,%_>?øÉÊËÈÍÎÏÌ`:#@'=\"Øabcdefghi«»ðýþ±°jklmnopqrªºæ¸Æ¤µ~stuvwxyz¡¿ÐÝÞ®^£¥·©§¶¼½¾[]¯¨´×{ABCDEFGHI\u00adôöòóõ}JKLMNOPQR¹ûüùúÿ\\÷STUVWXYZ²ÔÖÒÓÕ0123456789³ÛÜÙÚ\u009f";

/** The text header is 40 lines of 80 characters, in ASCII or in EBCDIC, which older tapes use. */
function textHeader(bytes: Buffer): string {
	const isEbcdic = bytes[0] === 0xc3 || bytes[0] === 0x40;
	const text = isEbcdic ? Array.from(bytes, (byte) => EBCDIC[byte - 0x40] ?? " ").join("") : bytes.toString("latin1");
	const lines = Array.from({ length: 40 }, (_, line) => text.slice(line * 80, line * 80 + 80).trimEnd());
	// An empty line still carries its number, such as "C17".
	return lines.filter((line) => !/^C?\s*\d*\s*$/.test(line)).join("\n");
}

/** The scalar divides if it is negative and multiplies if it is positive. */
const scaled = (value: number, scalar: number) => (scalar < 0 ? value / -scalar : value * (scalar || 1));

interface Survey {
	samples: number;
	interval: number;
	bytesPerSample: number;
	fixedLength: boolean;
	lengthUnit: string | null;
}

/** One trace header: its numbers in the survey, its position and its length. */
function traceAt(header: Buffer, survey: Survey) {
	const scalar = header.readInt16BE(70);
	const position = (at: number) => scaled(header.readInt32BE(at), scalar);
	const midpoint = [position(180), position(184)];
	const [x, y] = midpoint.some((value) => value !== 0) ? midpoint : [position(72), position(76)];
	const code = header.readInt16BE(88);
	const row: [string, Cell][] = [
		["inline", header.readInt32BE(188)],
		["crossline", header.readInt32BE(192)],
		["ensemble", header.readInt32BE(20)],
		["x", x],
		["y", y],
	];
	const samples = survey.fixedLength ? survey.samples : header.readUInt16BE(114) || survey.samples;
	return { row, x, y, samples, unit: ANGLES[code] ?? survey.lengthUnit };
}

function surveyOf(file: Buffer): Survey & { first: number; revision: string; sampleFormat: string } {
	if (file.length < HEADERS + TRACE_HEADER) invalid("this is not a SEG-Y file");
	const [bytesPerSample, sampleFormat] =
		SAMPLES[file.readInt16BE(TEXT + 24)] ?? invalid("the sample format is unknown");
	const [major, minor] = file.subarray(TEXT + 300);
	const extended = major > 0 ? file.readInt16BE(TEXT + 304) : 0;
	const samples = file.readUInt16BE(TEXT + 20);
	if (extended < 0 || !samples) invalid("the binary header is not complete");
	const first = HEADERS + extended * TEXT;
	return {
		samples,
		interval: file.readUInt16BE(TEXT + 16),
		bytesPerSample,
		sampleFormat,
		// Many files hold a wrong length in their trace headers. If traces of the declared length fill
		// the file exactly, that length is right.
		fixedLength: (file.length - first) % (TRACE_HEADER + samples * bytesPerSample) === 0,
		lengthUnit: LENGTHS[file.readInt16BE(TEXT + 54)] ?? null,
		first,
		revision: `${major}.${minor}`,
	};
}

export const segyFormat = datasetFormat("segy", { id: "segy-seismic", version: "0.1.0" }, (bytes, units) => {
	const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const survey = surveyOf(file);
	const layer = new LayerBuilder("traces", ["inline", "crossline", "ensemble", "x", "y"]);
	const positionUnits = new Set<string | null>();
	for (let at = survey.first; at < file.length; ) {
		if (at + TRACE_HEADER > file.length) invalid("the last trace is cut short");
		const { row, x, y, samples, unit } = traceAt(file.subarray(at, at + TRACE_HEADER), survey);
		layer.add(row);
		layer.locate(x || y ? "Point" : null, [x, y, x, y]);
		positionUnits.add(unit);
		at += TRACE_HEADER + samples * survey.bytesPerSample;
		if (at > file.length) invalid("the last trace is cut short");
	}
	// Traces that disagree about the unit leave it unknown.
	const [unit] = positionUnits.size === 1 ? positionUnits : [null];
	const facts = {
		revision: survey.revision,
		samplesPerTrace: survey.samples,
		sampleIntervalMicroseconds: survey.interval,
		sampleFormat: survey.sampleFormat,
		textHeader: textHeader(file.subarray(0, TEXT)),
	};
	const stated = new Map(unit ? ["x", "y"].map((field) => [field, unit] as const) : []);
	const layers = [layer.finish(units, null, { units: stated, facts })];
	return { kind: "seismic", title: null, layers, notRead: ["recorded samples"] };
});
