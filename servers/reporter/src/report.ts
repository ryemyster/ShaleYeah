/** The rules of a report: every value as its source states it, nothing left out, and no number that no source has. */
import { createHash } from "node:crypto";
import type { WorkProduct } from "@shaleyeah/contracts";
import { evidenceValues, reviewJson, type SharedWork, unsupportedNumbers } from "@shaleyeah/sdk";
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

/** The percentage of a rate of return that the source states as a fraction. No other value gets one. */
const percentOf = ({ id, value, unit }: Finding & { value?: unknown; unit?: unknown }) =>
	id.toLowerCase().includes("irr") && unit === "fraction" && typeof value === "number"
		? Number((value * 100).toPrecision(12))
		: undefined;
/** A value with its unit and its basis. A rate of return as a fraction also gets its percentage. */
function rendered(finding: Finding): string {
	if (finding.basis === "unknown") return `unavailable (${literal(finding.reason)})`;
	const { value, unit, basis } = finding;
	const percent = percentOf(finding);
	return percent !== undefined
		? `${percent}% (source: ${value} fraction; ${basis})`
		: `${literal(value)} ${literal(unit)} (${basis})`;
}
/** So many findings of one work stand in a list. The work itself has all of them. */
export const MAX_STATED = 40;
/** What a work states, in the words of the report: each finding with its value, unit and basis. */
export const statedFindings = ({ shared }: ReportSource): Record<string, string> =>
	Object.fromEntries(shared.work.findings.slice(0, MAX_STATED).map((finding) => [finding.id, rendered(finding)]));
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

/** The value of a source that somebody may have rounded, so that a refusal can say how it has to be written. */
function nearestValue(written: string, sources: readonly ReportSource[]): string {
	const values = sources.flatMap(({ shared }) =>
		shared.work.findings.flatMap((finding) =>
			[finding.value, percentOf(finding)].filter((value) => typeof value === "number"),
		),
	);
	const apart = (value: number) => Math.abs(value - Number(written));
	const [nearest] = values.filter((value) => apart(value) <= Math.abs(value) / 100).sort((a, b) => apart(a) - apart(b));
	return nearest === undefined ? "" : `. The nearest is ${nearest}: write it like this, or leave the number out`;
}
/** Every number of the summary has to stand in the report. Otherwise it would come from nowhere. */
function checkNumbers(summary: string, body: string, sources: readonly ReportSource[]) {
	// The digits in the hash of a work are no value.
	const [invented] = unsupportedNumbers(summary, body.replace(/^Work: .*$/gm, ""));
	if (invented !== undefined)
		deny("unsupported_number", `${invented} stands in no source${nearestValue(invented, sources)}`);
}
/** Refuse a source that is none, and name the ones that there are. */
export const unknownSource = (sources: readonly ReportSource[]): never =>
	deny("source_not_supplied", `the reviewed works are ${sources.map(({ sourceId }) => sourceId).join(", ")}`);
/** Every finding that a highlight can name. All at once, so that one correction is enough for the whole report. */
const findingsOf = (sources: readonly ReportSource[]) =>
	sources.map((source) => `${source.sourceId}: ${Object.keys(statedFindings(source)).join(", ")}`).join("; ");
/** The one finding that an ID without its first part, or with another sign in it, can only mean. */
function meantFinding(written: string, findings: readonly Finding[]): string {
	const plain = (id: string) => `-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
	const meant = findings.filter(({ id }) => plain(id).endsWith(plain(written)));
	return meant.length === 1 ? `, write "${meant[0].id}"` : "";
}
function wrongHighlight({ sourceId, findingId }: Written["highlights"][number], sources: readonly ReportSource[]) {
	const source = sources.find((item) => item.sourceId === sourceId);
	if (!source) return { code: "source_not_supplied", reason: "no reviewed work has this source ID" };
	const { findings } = source.shared.work;
	if (findings.some(({ id }) => id === findingId)) return undefined;
	const reason = `${sourceId} has no finding of this ID${meantFinding(findingId, findings)}`;
	return { code: "unknown_highlight", reason };
}
/** Refuse all wrong highlights at once. A model that learned of one at a time gave up before the last. */
function checkHighlights({ highlights }: Written, sources: readonly ReportSource[]) {
	const wrong = highlights.flatMap((highlight, index) => {
		const found = wrongHighlight(highlight, sources);
		return found ? [{ code: found.code, text: `highlight ${index + 1}: ${found.reason}` }] : [];
	});
	if (wrong.length)
		deny(
			wrong[0].code,
			`${wrong.map(({ text }) => text).join("; ")}. This report has only these findings: ${findingsOf(sources)}`,
		);
}
function highlighted(written: Written, sources: readonly ReportSource[]) {
	checkHighlights(written, sources);
	return written.highlights.map(({ sourceId, findingId }) => {
		const { work } = sources.find((item) => item.sourceId === sourceId)!.shared;
		const finding = work.findings.find(({ id }) => id === findingId)!;
		return `${findingLine(finding)}. From ${literal(work.scope.employeeId)} (${literal(sourceId)})`;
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
	checkNumbers(written.summary, [...head, body].join("\n"), sources);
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
