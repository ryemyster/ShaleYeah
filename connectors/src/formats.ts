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

function curve(line: string, units: SourceUnit[]): SourceUnit {
	const dot = line.indexOf(".");
	if (dot <= 0) throw new Error("Invalid LAS curve");
	const field = line.slice(0, dot).trim();
	const unit = line.slice(dot + 1).split(/[\s:]/, 1)[0];
	if (!field || !unit || units.some((item) => item.field === field)) throw new Error("Invalid LAS units");
	return { field, unit, origin: "header" };
}

/** Whether a data line holds measurements; a line that repeats the curve names is skipped. */
function isMeasurement(line: string, units: SourceUnit[]): boolean {
	const fields = line.split(/\s+/);
	if (fields.length !== units.length) throw new Error("Invalid LAS row");
	if (fields.every((field, index) => field === units[index].field)) return false;
	if (!fields.every((field) => NUMBER.test(field) && Number.isFinite(Number(field))))
		throw new Error("Invalid LAS row");
	return true;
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

function lasUnits(sections: Map<string, string[]>): SourceUnit[] {
	const units: SourceUnit[] = [];
	for (const line of sections.get("C") ?? []) units.push(curve(line, units));
	return units;
}

export const lasFormat: SourceFormatProfile = {
	format: "las",
	parserRef: { id: "las-shape", version: "0.1.0" },
	inspect(bytes, source) {
		const sections = lasSections(decode(bytes));
		const version = sections.get("V") ?? [];
		const units = lasUnits(sections);
		const rows = (sections.get("A") ?? []).filter((line) => isMeasurement(line, units));
		if (
			!version.some((line) => /^VERS\s*\.\s*2(?:\.0)?(?:\s|:|$)/i.test(line)) ||
			!version.some((line) => /^WRAP\s*\.\s*NO(?:\s|:|$)/i.test(line)) ||
			!sections.has("W") ||
			!units.length ||
			!rows.length
		)
			throw new Error("Unsupported LAS shape");
		const declared = (expected: SourceUnit) =>
			expected.origin === "header" &&
			units.some((actual) => actual.field === expected.field && actual.unit === expected.unit);
		if (!source.units.every(declared)) throw new Error("LAS units disagree with declaration");
		return units;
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
