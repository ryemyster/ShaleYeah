/** The rules of a report: every value as its source states it, nothing left out, and no number that no source has. */
import { createHash } from "node:crypto";
import type { WorkProduct } from "@shaleyeah/contracts";
import { evidenceValues, reviewJson, type SharedWork } from "@shaleyeah/sdk";
import { z } from "zod";

const DAY = 86_400_000;
const text = (longest: number) => z.string().trim().min(1).max(longest);
/** What the owner of the report asks for. The employee reads it, and cannot change it. */
export const requirementsSchema = z
	.object({
		version: z.literal("0.1.0"),
		audience: text(256),
		purpose: text(2048),
		templateId: evidenceValues.id,
		disclosures: z.array(text(4096)).min(1).max(32),
		/** Evidence behind a source may be this old, counted from the day of the report. */
		maxEvidenceAgeDays: z.number().int().min(1).max(3650),
	})
	.strict();
export type Requirements = z.infer<typeof requirementsSchema>;

/** What the employee writes: a summary in its own words, and which findings the reader should see first. */
export const reportDraftSchema = z
	.object({
		summary: text(4000),
		highlights: z
			.array(z.object({ sourceId: evidenceValues.id, findingId: evidenceValues.id }).strict())
			.min(1)
			.max(24),
	})
	.strict();
export type Written = z.infer<typeof reportDraftSchema>;

/** One reviewed work product, and the file that it came in. */
export interface ReportSource {
	/** The evidence ID of the file. */
	sourceId: string;
	shared: SharedWork;
}
type Finding = WorkProduct["findings"][number];

export class ReportError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant. */
		where = "",
	) {
		super(`Reporter blocked: ${code}${where && ` (${where})`}`);
	}
}
export function deny(code: string, where?: string): never {
	throw new ReportError(code, where);
}

const hash = (value: unknown) => createHash("sha256").update(reviewJson(value)).digest("hex");
/** The same item in the report. Two sources can use one ID for different things. */
const reportId = (kind: "finding" | "assumption", { shared }: ReportSource, id: string) =>
	`${kind}.report.${hash([shared.work.artifact, id]).slice(0, 40)}`;
/** Text of a source stays text: it can start no link, no code and no new line. */
const literal = (value: unknown) =>
	String(value)
		.replace(/[\\`[\]]/g, "\\$&")
		.replaceAll("<", "&lt;")
		.replace(/[\r\n]+/g, " ");

/** A value with its unit and its basis. A rate of return as a fraction also gets its percentage. */
function rendered(finding: Finding): string {
	if (finding.basis === "unknown") return `unavailable (${literal(finding.reason)})`;
	const { id, value, unit, basis } = finding;
	const isRate = id.toLowerCase().includes("irr") && unit === "fraction" && typeof value === "number";
	return isRate
		? `${Number((value * 100).toPrecision(12))}% (source: ${value} fraction; ${basis})`
		: `${literal(value)} ${literal(unit)} (${basis})`;
}
const findingLine = (finding: Finding) => `- ${literal(finding.id)}: ${rendered(finding)}`;

/** Findings with the same ID and another value. Only these are compared, and no other two. */
function conflictsOf(sources: readonly ReportSource[]) {
	const known = sources.flatMap(({ sourceId, shared }) =>
		shared.work.findings.flatMap(({ id, basis, value, unit }) =>
			basis === "unknown" ? [] : [{ sourceId, findingId: id, value, unit }],
		),
	);
	return [...new Set(known.map(({ findingId }) => findingId))].flatMap((findingId) => {
		const stated = known
			.filter((item) => item.findingId === findingId)
			.map(({ sourceId, value, unit }) => ({ sourceId, value, unit }));
		const values = new Set(stated.map(({ value, unit }) => reviewJson({ value, unit })));
		return values.size > 1 ? [{ findingId, stated }] : [];
	});
}
/** Everything that a reader has to know before relying on the report. */
export function openPointsOf(sources: readonly ReportSource[], { maxEvidenceAgeDays }: Requirements, now: Date) {
	const each = <Item>(pick: (work: WorkProduct) => Item[]) =>
		sources.flatMap(({ sourceId, shared }) => pick(shared.work).map((item) => ({ sourceId, ...item })));
	return {
		conflicts: conflictsOf(sources),
		unknown: each(({ findings }) =>
			findings.flatMap(({ id, basis, reason }) =>
				basis === "unknown" ? [{ findingId: id, reason: reason ?? "" }] : [],
			),
		),
		oldEvidence: each(({ evidence }) =>
			evidence.flatMap(({ id, asOf }) => {
				const ageInDays = Math.floor((now.getTime() - Date.parse(asOf)) / DAY);
				return ageInDays > maxEvidenceAgeDays ? [{ evidenceId: id, asOf, ageInDays }] : [];
			}),
		),
	};
}
type OpenPoints = ReturnType<typeof openPointsOf>;

function sourceSection({ sourceId, shared }: ReportSource): string[] {
	const { work, decision, approvedBy } = shared;
	const { artifact, scope, confidence, uncertainty, findings, assumptions } = work;
	return [
		"",
		`## Source: ${literal(sourceId)}`,
		`Prepared by: ${literal(scope.employeeId)}, task ${literal(scope.taskId)}`,
		`Work: ${literal(artifact.id)}, revision ${literal(artifact.revision)}`,
		approvedBy === "policy"
			? `Approved: ${decision.decidedAt}, by a policy of the owner. No person approved it`
			: `Approved: ${decision.decidedAt}, by ${literal(decision.reviewer.principalId)}`,
		`Source confidence: ${confidence === undefined ? "unavailable" : `${confidence} (fraction)`}`,
		`Uncertainty: ${literal(uncertainty)}`,
		...findings.map(findingLine),
		...assumptions.map(({ id, statement }) => `- Assumption ${literal(id)}: ${literal(statement)}`),
	];
}
function openSection({ conflicts, unknown, oldEvidence }: OpenPoints): string[] {
	const lines = [
		...conflicts.map(
			({ findingId, stated }) =>
				`- Conflicting findings: ${literal(findingId)}: ${stated.map(({ sourceId, value, unit }) => `${literal(value)} ${literal(unit)} (${literal(sourceId)})`).join(", ")}`,
		),
		...unknown.map(({ sourceId, findingId }) => `- Unknown: ${literal(findingId)} (${literal(sourceId)})`),
		...oldEvidence.map(
			({ sourceId, evidenceId, ageInDays }) =>
				`- Old evidence: ${literal(evidenceId)}, ${ageInDays} days (${literal(sourceId)})`,
		),
	];
	return [
		"",
		"## Open points",
		...(lines.length ? lines : ["- None was found. Only findings with the same ID are compared"]),
	];
}

/** Every number, with its sign. A date is one number. */
const numbersIn = (words: string) =>
	new Set(
		words
			.replace(/(\d{4}-\d{2}-\d{2})T[\d:.]+/g, "$1")
			.replaceAll("\u2212", "-")
			.match(/(?:(?<![\p{L}\p{N}])-)?\d+(?:[-.,:/]\d+)*/gu) ?? [],
	);
/** Every number of the summary has to stand in the report. Otherwise it would come from nowhere. */
function checkNumbers(summary: string, body: string) {
	// The digits in the hash of a work are no value.
	const supported = numbersIn(body.replace(/^Work: .*$/gm, ""));
	const invented = [...numbersIn(summary)].find((number) => !supported.has(number));
	if (invented !== undefined) deny("unsupported_number", `${invented} stands in no source`);
}
function highlighted({ highlights }: Written, sources: readonly ReportSource[]) {
	return highlights.map(({ sourceId, findingId }, index) => {
		const source = sources.find((item) => item.sourceId === sourceId);
		const finding = source?.shared.work.findings.find(({ id }) => id === findingId);
		if (!source || !finding) return deny("unknown_highlight", `highlight ${index + 1}`);
		return `${findingLine(finding)}. From ${literal(source.shared.work.scope.employeeId)} (${literal(sourceId)})`;
	});
}

/** The whole report. The summary and the choice of highlights are the employee's, and everything else is the sources'. */
export function assembleReport(
	sources: readonly ReportSource[],
	requirements: Requirements,
	written: Written,
	now: Date,
) {
	const openPoints = openPointsOf(sources, requirements, now);
	const body = [...openSection(openPoints), ...sources.flatMap(sourceSection)].join("\n");
	const head = [
		"# Report",
		`Audience: ${literal(requirements.audience)}`,
		`Purpose: ${literal(requirements.purpose)}`,
		`Template: ${literal(requirements.templateId)}`,
		"Private draft. It is not published, and a person decides about every use",
		"",
		"## Disclosures",
		...requirements.disclosures.map((disclosure) => `- ${literal(disclosure)}`),
	];
	const highlights = highlighted(written, sources);
	checkNumbers(written.summary, [...head, body].join("\n"));
	const own = [
		"",
		"## Summary",
		literal(written.summary),
		"",
		"_Written by the Reporter and not verified. The values below count._",
	];
	const markdown = `${[...head, ...own, "", "## Highlights", ...highlights].join("\n")}\n${body}\n`;
	return { markdown, openPoints };
}

/** The findings and assumptions of all sources, under IDs of the report. */
export const reportedWork = (sources: readonly ReportSource[]) => ({
	findings: sources.flatMap((source) =>
		source.shared.work.findings.map((finding) => ({
			...finding,
			id: reportId("finding", source, finding.id),
			evidenceIds: finding.basis === "measured" ? [source.sourceId] : [],
			assumptionIds: finding.assumptionIds.map((id) => reportId("assumption", source, id)),
		})),
	),
	assumptions: sources.flatMap((source) =>
		source.shared.work.assumptions.map((assumption) => ({
			...assumption,
			id: reportId("assumption", source, assumption.id),
			evidenceIds: [source.sourceId],
		})),
	),
});
