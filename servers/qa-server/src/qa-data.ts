/** Turns one source into rows that rules can check. Nothing is inferred: a well, a period or a unit counts only if
 * the file states it, or if the approved rules say where it stands. */
import { validateContract } from "@shaleyeah/contracts";
import type { BoundSource } from "@shaleyeah/sdk";
import { parse } from "csv-parse/sync";
import { z } from "zod";

const MAX_ROWS = 10_000;
const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[a-zA-Z0-9._:-]+$/);
/** The name of an observation. A name that an object already has could stand for something else. */
export const fieldName = id.refine((value) => !["__proto__", "constructor", "prototype"].includes(value));
const value = z.union([z.number().finite(), z.string().max(4096), z.boolean(), z.null()]);
const basis = z.enum(["measured", "assumed", "unknown"]);
const observation = z
	.object({
		value: value.optional(),
		unit: z.string().max(128).optional(),
		basis,
		evidenceIds: z.array(id).max(256).optional(),
		assumptionIds: z.array(id).max(256).optional(),
	})
	.strict();
const rowSchema = z
	.object({
		id,
		assetId: id.optional(),
		wellId: id.optional(),
		period: z.string().min(1).max(128).optional(),
		asOf: z.string().max(128).optional(),
		fields: z.record(fieldName, observation),
	})
	.strict();
export type QARow = z.infer<typeof rowSchema>;
export type Observation = z.infer<typeof observation>;
export const normalizedQADataSchema = z
	.object({
		schemaVersion: z.literal("0.1.0"),
		kind: z.literal("normalized-qa-data"),
		rows: z.array(rowSchema).max(MAX_ROWS),
	})
	.strict();

const columnName = z.string().min(1).max(256);
/** Where a value stands: in a column, or the same for the whole file. */
const cell = z.union([
	z.object({ column: columnName }).strict(),
	z.object({ constant: z.string().min(1).max(128) }).strict(),
]);
const rowKeys = { assetId: cell, wellId: cell, period: cell, asOf: cell };
/** What the approved rules say about one source, for a file that does not say it itself. */
export const sourceMappingSchema = z.union([
	z
		.object({
			sourceId: id,
			columns: z.object(rowKeys).partial().strict(),
			fields: z.record(fieldName, z.object({ column: columnName, basis: basis.default("measured") }).strict()),
		})
		.strict(),
	/** The findings of a work product that state its well and its period. */
	z.object({ sourceId: id, wellIdFinding: fieldName.optional(), periodFinding: fieldName.optional() }).strict(),
]);
export type SourceMapping = z.infer<typeof sourceMappingSchema>;
type TableMapping = Extract<SourceMapping, { columns: unknown }>;

export interface QAData {
	rows: QARow[];
	/** Where something stands in the file as it was supplied, if that is not the place in `rows`. */
	locate: (index: number, part: string) => string;
}
interface Recipient {
	customerId: string;
	assetId: string;
}

/** A number is a number, and an empty cell is unknown. So is text in a column that has a unit, such as the mark of an
 * agency for a value that it holds back. Elsewhere text stays the text that it is. */
function observed(text: string, unit: string | undefined, stated: z.infer<typeof basis>) {
	const known = text.trim();
	if (!known) return { value: null, unit, basis: "unknown" as const };
	const number = Number(known);
	const isNumber = NUMBER.test(known) && Number.isFinite(number);
	if (!isNumber && unit !== undefined) return { value: known, unit, basis: "unknown" as const };
	return { value: isNumber ? number : known, unit, basis: stated };
}

function readTable({ text, source }: BoundSource, mapping: TableMapping): QAData {
	const records: Record<string, string>[] = parse(text, { bom: true, columns: true, skip_empty_lines: true });
	if (records.length > MAX_ROWS) throw new Error("too_many_rows");
	const { columns, fields } = mapping;
	const used = [...Object.values(columns), ...Object.values(fields)].flatMap((item) =>
		"column" in item ? [item.column] : [],
	);
	if (used.some((column) => !Object.hasOwn(records[0] ?? {}, column))) throw new Error("unknown_column");
	const units = new Map(source.units.map(({ field, unit }) => [field, unit]));
	const keysOf = (record: Record<string, string>) =>
		Object.entries(columns).flatMap(([name, where]) => {
			const found = "column" in where ? record[where.column].trim() : where.constant;
			return found ? [[name, found]] : [];
		});
	const rows = records.map((record, index) =>
		rowSchema.parse({
			id: `record.${index + 1}`,
			...Object.fromEntries(keysOf(record)),
			fields: Object.fromEntries(
				Object.entries(fields).map(([name, { column, basis }]) => [
					name,
					observed(record[column], units.get(column), basis),
				]),
			),
		}),
	);
	const columnOf = (part: string) => {
		const [, name, field] = part.split("/");
		const where = name === "fields" ? fields[field] : columns[name as keyof typeof columns];
		return where && "column" in where ? `/${where.column}` : "";
	};
	return { rows, locate: (index, part) => `/records/${index + 1}${columnOf(part)}` };
}

/** A work product is one row, with its findings as observations. */
function readWork(
	input: unknown,
	recipient: Recipient,
	{ wellIdFinding, periodFinding }: { wellIdFinding?: string; periodFinding?: string },
): QAData {
	const work = validateContract(input);
	if (work.kind !== "work-product") throw new Error("unsupported_qa_source");
	const { scope, findings, evidence } = work;
	if (scope.customerId !== recipient.customerId || scope.assetId !== recipient.assetId)
		throw new Error("access_denied");
	const place = (findingId?: string) => findings.findIndex(({ id }) => id === findingId);
	const stated = (findingId?: string) => {
		const finding = findings[place(findingId)];
		return finding?.basis === "measured" && typeof finding.value === "string" ? finding.value : undefined;
	};
	const oldest = evidence.map(({ asOf }) => asOf).sort((left, right) => Date.parse(left) - Date.parse(right))[0];
	const row = rowSchema.parse({
		id: work.artifact.id,
		assetId: scope.assetId,
		wellId: stated(wellIdFinding),
		period: stated(periodFinding),
		asOf: oldest,
		fields: Object.fromEntries(
			findings.map(({ id, value, unit, basis, evidenceIds, assumptionIds }) => [
				id,
				{ value, unit, basis, evidenceIds, assumptionIds },
			]),
		),
	});
	const places: Record<string, string> = {
		assetId: "/scope/assetId",
		wellId: `/findings/${place(wellIdFinding)}/value`,
		period: `/findings/${place(periodFinding)}/value`,
		asOf: `/evidence/${evidence.findIndex(({ asOf }) => asOf === oldest)}/asOf`,
	};
	const locate = (part: string) => {
		const [, name, field, detail] = part.split("/");
		// A finding that is not there has no place of its own.
		if (name === "fields") return place(field) < 0 ? "/findings" : `/findings/${place(field)}/${detail}`;
		return (places[name] ?? "/findings").replace("/findings/-1/value", "/findings");
	};
	return { rows: [row], locate: (_index, part) => locate(part) };
}

/** The rows of one source. Throws if the file is none of the kinds that the rules can check. */
export function decodeQAData(source: BoundSource, recipient: Recipient, mapping?: SourceMapping): QAData {
	const [table, stated] = mapping && "columns" in mapping ? [mapping, {}] : [undefined, mapping ?? {}];
	if (source.source.format === "csv") {
		if (!table) throw new Error("mapping_required");
		return readTable(source, table);
	}
	if (table) throw new Error("unsupported_qa_source");
	const input = JSON.parse(source.text);
	if (input?.kind === "normalized-qa-data")
		return { rows: normalizedQADataSchema.parse(input).rows, locate: (index, part) => `/rows/${index}${part}` };
	return readWork(input, recipient, stated);
}
