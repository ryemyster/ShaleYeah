/** Installed format profiles. Geological and financial interpretation stays in each server. */
import type { SourceUnit } from "@shaleyeah/contracts";
import { parse } from "csv-parse/sync";
import type { SourceDescriptor, SourceFormatProfile } from "./plugins.js";

const MAX_JSON_DEPTH = 64;
const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

function decode(bytes: Uint8Array): string {
	const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	if (text.includes("\0")) throw new Error("Invalid source text");
	return text;
}

export const csvFormat: SourceFormatProfile = {
	format: "csv",
	parserRef: { id: "csv-parse", version: "7.0.3" },
	inspect(bytes, source) {
		const rows: string[][] = parse(decode(bytes), { bom: true, skip_empty_lines: true, max_record_size: 1048576 });
		const header = rows[0] ?? [];
		if (rows.length < 2 || !header.length || header.some((field) => !field) || new Set(header).size !== header.length)
			throw new Error("Invalid CSV header");
		if (source.units.some((unit) => unit.origin !== "operator-declared" || !header.includes(unit.field)))
			throw new Error("Invalid CSV units");
		return source.units;
	},
};

interface LasCurve {
	field: string;
	unit: string;
}

function lasCurves(lines: string[]): LasCurve[] {
	const curves = lines.map((line) => {
		const dot = line.indexOf(".");
		return { field: line.slice(0, dot).trim(), unit: line.slice(dot + 1).split(/[\s:]/, 1)[0] };
	});
	const names = new Set(curves.map(({ field }) => field));
	if (!curves.length || names.has("") || names.size !== curves.length) throw new Error("Invalid LAS curves");
	return curves;
}

/** Every value must be a number. A wrapped log spreads one depth over several lines. */
function checkLasRows(lines: string[], curves: LasCurve[], wrapped: boolean): void {
	let values = 0;
	for (const line of lines) {
		const fields = line.split(/\s+/);
		// Some logs repeat the curve names above the data.
		if (fields.length === curves.length && fields.every((field, index) => field === curves[index].field)) continue;
		if (!wrapped && fields.length !== curves.length) throw new Error("Invalid LAS row");
		if (!fields.every((field) => NUMBER.test(field) && Number.isFinite(Number(field))))
			throw new Error("Invalid LAS row");
		values += fields.length;
	}
	if (!values || values % curves.length) throw new Error("Invalid LAS row");
}

/** LAS lines by section letter, without blanks and comments. */
function lasSections(text: string): Map<string, string[]> {
	const sections = new Map<string, string[]>([["", []]]);
	let current = "";
	for (const raw of text.split("\n")) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		if (line.startsWith("~")) {
			current = line.slice(1, 2).toUpperCase();
			if (!sections.has(current)) sections.set(current, []);
		} else sections.get(current)?.push(line);
	}
	return sections;
}

export const lasFormat: SourceFormatProfile = {
	format: "las",
	parserRef: { id: "las-shape", version: "0.2.0" },
	inspect(bytes, source) {
		const sections = lasSections(decode(bytes));
		const version = sections.get("V") ?? [];
		const wrap = version.map((line) => /^WRAP\s*\.\s*(YES|NO)(?:\s|:|$)/i.exec(line)?.[1]).find(Boolean);
		if (
			!version.some((line) => /^VERS\s*\.\s*(?:1\.20?|2(?:\.0+)?)(?:\s|:|$)/i.test(line)) ||
			!wrap ||
			!sections.has("W")
		)
			throw new Error("Unsupported LAS shape");
		const curves = lasCurves(sections.get("C") ?? []);
		checkLasRows(sections.get("A") ?? [], curves, wrap.toUpperCase() === "YES");
		const declared = (expected: SourceUnit) =>
			expected.origin === "header" &&
			curves.some((actual) => actual.field === expected.field && actual.unit === expected.unit);
		if (!source.units.every(declared)) throw new Error("LAS units disagree with declaration");
		// A curve without a unit is left out here. Geowiz reports it to the reviewer.
		return curves.filter(({ unit }) => unit).map((found) => ({ ...found, origin: "header" }));
	},
};

function checkDepth(value: unknown, level = 0): void {
	if (level > MAX_JSON_DEPTH) throw new Error("JSON is nested too deeply");
	if (value === null || typeof value !== "object") return;
	for (const item of Object.values(value)) checkDepth(item, level + 1);
}

/** Follow a dotted field name such as "wells.depth", looking inside every list on the way. */
function hasField(value: unknown, segments: string[]): boolean {
	if (Array.isArray(value)) return value.some((item) => hasField(item, segments));
	if (!segments.length) return true;
	if (value === null || typeof value !== "object" || !Object.hasOwn(value, segments[0])) return false;
	return hasField((value as Record<string, unknown>)[segments[0]], segments.slice(1));
}

function jsonUnitsMatch(root: unknown, source: SourceDescriptor): boolean {
	return source.units.every((unit) => unit.origin !== "header" && hasField(root, unit.field.split(".")));
}

export const jsonFormat: SourceFormatProfile = {
	format: "json",
	parserRef: { id: "json-shape", version: "0.1.0" },
	inspect(bytes, source) {
		const root: unknown = JSON.parse(decode(bytes));
		if (root === null || typeof root !== "object") throw new Error("JSON source must be an object or a list");
		checkDepth(root);
		if (!jsonUnitsMatch(root, source)) throw new Error("Invalid JSON units");
		return source.units;
	},
};

export const standardFormats: readonly SourceFormatProfile[] = [lasFormat, csvFormat, jsonFormat];
