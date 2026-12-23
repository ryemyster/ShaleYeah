#!/usr/bin/env tsx
import { createHash } from "node:crypto";
/**
 * Enhanced LAS file parser for SHALE YEAH geological analysis
 * Extracts curve data, metadata, and validates depth intervals
 */
import fs from "node:fs";

interface LASCurve {
	name: string;
	unit: string;
	description: string;
	data: number[];
}

interface LASData {
	version: string;
	well_name: string;
	depth_unit: string;
	depth_start: number;
	depth_stop: number;
	depth_step: number;
	null_value: number;
	curves: LASCurve[];
	depth_data: number[];
	rows: number;
	company?: string;
	field?: string;
	location?: string;
	parameters: Record<string, LASHeaderItem>;
	/** Header items given twice with different values. Neither value is used. */
	conflicting_items: string[];
	content_hash: string;
}

interface LASHeaderItem {
	unit: string;
	value: string;
	description: string;
}

type LASInputCode =
	| "invalid_header"
	| "unsupported_version"
	| "unsupported_layout"
	| "invalid_units"
	| "duplicate_curve"
	| "invalid_data"
	| "invalid_depth"
	| "invalid_assumptions";

/** Safe to return over MCP: neither the path nor header/data contents enter diagnostics. */
export class LASInputError extends Error {
	constructor(
		readonly code: LASInputCode,
		readonly line?: number,
	) {
		super(`LAS input: ${code}${line === undefined ? "" : ` at line ${line}`}`);
		this.name = "LASInputError";
	}
}

export function readLASNumber(value: string): number | null {
	if (!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(value)) return null;
	const result = Number(value);
	return Number.isFinite(result) ? result : null;
}

function numeric(value: string, code: LASInputCode, line?: number): number {
	const result = readLASNumber(value);
	if (result === null) throw new LASInputError(code, line);
	return result;
}

function header(line: string, number: number): { name: string } & LASHeaderItem {
	const colon = line.indexOf(":");
	const before = colon < 0 ? line : line.slice(0, colon);
	const dot = before.indexOf(".");
	if (dot < 1) throw new LASInputError("invalid_header", number);
	const name = before.slice(0, dot).trim().toUpperCase();
	if (!name || /\s/.test(name)) throw new LASInputError("invalid_header", number);
	const after = before.slice(dot + 1);
	const space = after.search(/\s/);
	const unit = space < 0 ? after : after.slice(0, space);
	const value = space < 0 ? "" : after.slice(space).trim();
	return { name, unit, value, description: colon < 0 ? "" : line.slice(colon + 1).trim() };
}

/** Equal but for rounding. `size` is the size of the numbers that `a` and `b` were worked out from. */
function close(a: number, b: number, size = Math.max(Math.abs(a), Math.abs(b))): boolean {
	return Math.abs(a - b) <= 32 * Number.EPSILON * Math.max(1, size);
}

/** Logs write the same unit in several ways. */
const DEPTH_UNITS: Record<string, string> = {
	M: "m",
	METER: "m",
	METERS: "m",
	METRE: "m",
	METRES: "m",
	F: "ft",
	FT: "ft",
	FEET: "ft",
};

interface Row {
	values: string[];
	line: number;
}
interface Sections {
	seen: Set<string>;
	headers: Record<"V" | "W" | "P", Record<string, LASHeaderItem>>;
	conflicts: Set<string>;
	curves: LASCurve[];
	rows: Row[];
}

const DEPTH_RANGE = new Set(["STRT", "STOP", "STEP", "NULL"]);

function decode(bytes: Uint8Array): string {
	try {
		const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		if (!content.includes("\0")) return content;
	} catch {
		// Reported below, like a null byte.
	}
	throw new LASInputError("invalid_data");
}

function addLine({ headers, conflicts, curves, rows }: Sections, section: string, text: string, line: number): void {
	if (section === "O") return;
	if (section === "A") {
		rows.push({ values: text.split(/\s+/), line });
		return;
	}
	const { name, ...item } = header(text, line);
	if (section === "C") {
		if (curves.some((curve) => curve.name === name)) throw new LASInputError("duplicate_curve", line);
		curves.push({ name, unit: item.unit, description: item.description, data: [] });
		return;
	}
	if (section !== "V" && section !== "W" && section !== "P") throw new LASInputError("invalid_header", line);
	const known = Object.hasOwn(headers[section], name) ? headers[section][name] : undefined;
	if (known && (section === "V" || DEPTH_RANGE.has(name))) throw new LASInputError("invalid_header", line);
	if (known && (known.unit !== item.unit || known.value !== item.value || known.description !== item.description))
		conflicts.add(name);
	headers[section][name] = item;
}

function readSections(content: string): Sections {
	const found: Sections = {
		seen: new Set(),
		headers: { V: {}, W: {}, P: {} },
		conflicts: new Set(),
		curves: [],
		rows: [],
	};
	let section = "";
	for (const [index, raw] of content.split(/\r?\n/).entries()) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		if (line.startsWith("~")) {
			section = line.slice(1, 2).toUpperCase();
			if (found.seen.has(section)) throw new LASInputError("invalid_header", index + 1);
			found.seen.add(section);
		} else addLine(found, section, line, index + 1);
	}
	if (!["V", "W", "C", "A"].every((name) => found.seen.has(name)) || !found.curves.length)
		throw new LASInputError("invalid_header");
	for (const name of found.conflicts) {
		delete found.headers.W[name];
		delete found.headers.P[name];
	}
	return found;
}

function required(items: Record<string, LASHeaderItem>, name: string): LASHeaderItem {
	const item = items[name];
	if (!item?.value) throw new LASInputError("invalid_header");
	return item;
}

/** LAS 1.2 writes the text items of ~W the other way round: description first, then the value. */
function wellItems(items: Record<string, LASHeaderItem>, version: number): Record<string, LASHeaderItem> {
	if (version !== 1.2) return items;
	const turned = ([name, item]: [string, LASHeaderItem]) =>
		[name, DEPTH_RANGE.has(name) ? item : { ...item, value: item.description, description: item.value }] as const;
	return Object.fromEntries(Object.entries(items).map(turned));
}

/** A wrapped log spreads one depth over several lines. A depth must end where a line ends. */
function depthRows(rows: Row[], wrapped: boolean, count: number): Row[] {
	if (!wrapped) return rows;
	const joined: Row[] = [];
	for (const { values, line } of rows) {
		const open = joined.at(-1);
		if (open && open.values.length < count) open.values.push(...values);
		else joined.push({ values: [...values], line });
	}
	return joined;
}

/** The depth must move in one direction, by the declared step if there is one. */
function checkDepth(depth: number, previous: number | undefined, direction: number, step: number, line: number): void {
	if (previous === undefined) return;
	const difference = depth - previous;
	if (
		difference === 0 ||
		Math.sign(difference) !== direction ||
		(step !== 0 && !close(difference, step, Math.abs(depth)))
	)
		throw new LASInputError("invalid_depth", line);
}

function layout(version: Record<string, LASHeaderItem>): { version: string; number: number; wrapped: boolean } {
	const { value } = required(version, "VERS");
	const number = numeric(value, "invalid_header");
	if (number !== 2 && number !== 1.2) throw new LASInputError("unsupported_version");
	const wrap = required(version, "WRAP").value.toUpperCase();
	if (wrap !== "NO" && wrap !== "YES") throw new LASInputError("unsupported_layout");
	return { version: value, number, wrapped: wrap === "YES" };
}

function depthRange(well: Record<string, LASHeaderItem>, curve: LASCurve) {
	const items = [required(well, "STRT"), required(well, "STOP"), required(well, "STEP")];
	const unitOf = (unit: string) => DEPTH_UNITS[unit.toUpperCase()];
	if (!unitOf(curve.unit) || items.some((item) => unitOf(item.unit) !== unitOf(curve.unit)))
		throw new LASInputError("invalid_units");
	const [start, stop, step] = items.map((item) => numeric(item.value, "invalid_header"));
	return { start, stop, step };
}

/** LAS 1.2 and 2.0, wrapped or not, with unique curves and a numeric depth index. */
function parseLASFile(filePath: string): LASData {
	const bytes = fs.readFileSync(filePath);
	const { headers, conflicts, curves, rows: lines } = readSections(decode(bytes));
	const { version, number, wrapped } = layout(headers.V);
	const well = wellItems(headers.W, number);
	const { start, stop, step } = depthRange(well, curves[0]);
	const nullValue = numeric(required(well, "NULL").value, "invalid_header");
	const rows = depthRows(lines, wrapped, curves.length);
	if (!rows.length) throw new LASInputError("invalid_data");
	const depthData: number[] = [];
	for (const { values: texts, line } of rows) {
		if (texts.length !== curves.length) throw new LASInputError("invalid_data", line);
		const values = texts.map((text) => numeric(text, "invalid_data", line));
		const depth = values[0];
		if (depth === nullValue) throw new LASInputError("invalid_depth", line);
		checkDepth(depth, depthData.at(-1), Math.sign(stop - start), step, line);
		depthData.push(depth);
		values.forEach((value, index) => curves[index].data.push(value === nullValue ? NaN : value));
	}
	if (!close(depthData[0], start) || !close(depthData[depthData.length - 1], stop))
		throw new LASInputError("invalid_depth");
	return {
		version,
		well_name: well.WELL?.value ?? "",
		depth_unit: curves[0].unit,
		depth_start: start,
		depth_stop: stop,
		depth_step: step,
		null_value: nullValue,
		curves,
		depth_data: depthData,
		rows: rows.length,
		parameters: headers.P,
		conflicting_items: [...conflicts],
		content_hash: createHash("sha256").update(bytes).digest("hex"),
		company: well.COMP?.value,
		field: well.FLD?.value,
		location: well.LOC?.value,
	};
}

// CLI usage
const main = () => {
	const filePath = process.argv[2];
	const options = process.argv.slice(3);

	if (!filePath) {
		console.error("Usage: las-parse <file.las> [--json|--summary]");
		console.error("Options:");
		console.error("  --json     Output full JSON data including curve arrays");
		console.error("  --summary  Output metadata summary only (default)");
		process.exit(1);
	}

	if (!fs.existsSync(filePath)) {
		console.error(`File not found: ${filePath}`);
		process.exit(1);
	}

	try {
		const lasData = parseLASFile(filePath);

		if (options.includes("--json")) {
			// Full JSON output with curve data
			console.log(JSON.stringify(lasData, null, 2));
		} else {
			// Summary output (default)
			const summary = {
				version: lasData.version,
				well_name: lasData.well_name,
				depth_unit: lasData.depth_unit,
				depth_range: `${lasData.depth_start}-${lasData.depth_stop}${lasData.depth_unit}`,
				depth_step: lasData.depth_step,
				rows: lasData.rows,
				curves: lasData.curves.map((c) => ({
					name: c.name,
					unit: c.unit,
					description: c.description,
					valid_points: c.data.filter((v) => !Number.isNaN(v)).length,
					null_points: c.data.filter((v) => Number.isNaN(v)).length,
				})),
				company: lasData.company,
				field: lasData.field,
				location: lasData.location,
			};

			console.log(JSON.stringify(summary, null, 2));
		}
	} catch (error) {
		console.error(`Error parsing LAS file: ${error}`);
		process.exit(1);
	}
};

// ESM compatible check
if (import.meta.url === `file://${process.argv[1]}`) {
	main();
}

export { type LASCurve, type LASData, parseLASFile };
