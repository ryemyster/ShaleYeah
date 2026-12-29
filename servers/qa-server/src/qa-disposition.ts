/** What is proposed about a result. The result itself is never edited, and a failure stays a failure. */
import { exactRefSchema, unsupportedNumbers } from "@shaleyeah/sdk";
import { z } from "zod";
import type { QARuleResult } from "./qa-rules.js";

const { id } = exactRefSchema.shape;
const action = z.enum(["request_repair", "defer", "accept_exception"]);
const words = {
	action,
	reason: z.string().trim().min(1).max(2000),
	repairOwner: id,
};
/** What the employee writes. Without a result it is the newest one, and without an end the latest that the policy allows. */
export const dispositionDraftSchema = z
	.object({ ...words, resultRef: exactRefSchema.optional(), expiresAt: z.iso.datetime({ offset: true }).optional() })
	.strict();
export const dispositionProposalSchema = z.object({ ...words, expiresAt: z.iso.datetime({ offset: true }) }).strict();
type Proposal = z.infer<typeof dispositionProposalSchema>;

/** The owner's own rules for dispositions. The employee reads them, and cannot change them. */
export const dispositionPolicySchema = z
	.object({
		version: z.literal("0.1.0"),
		id,
		revision: id,
		allowedActions: z.array(action).min(1).max(3),
		repairOwners: z.array(id).min(1).max(64),
		maxTtlSeconds: z.number().int().positive().max(86_400),
		allowCriticalExceptions: z.boolean(),
	})
	.strict();
type Policy = z.infer<typeof dispositionPolicySchema>;

type Result = Pick<QARuleResult, "status" | "severity" | "rule">;
/** The rules that nobody may accept an exception for. A rule that did not run has no result that one could accept. */
function withoutException(results: readonly Result[], { allowCriticalExceptions }: Policy) {
	const unresolved = results.filter(({ status }) => status === "UNTESTED" || status === "ERROR");
	const critical = results.filter(({ status, severity }) => status === "FAIL" && severity === "critical");
	return [...unresolved, ...(allowCriticalExceptions ? [] : critical)].map(({ rule }) => rule.id);
}

/** Refuse what the owner's policy does not allow, and say what it does. */
export function checkDisposition(
	{ action, repairOwner, expiresAt }: Proposal,
	policy: Policy,
	results: readonly Result[],
	now: Date,
	deny: (code: string, where?: string) => never,
) {
	const ends = Date.parse(expiresAt);
	if (ends <= now.getTime()) deny("expired");
	if (!policy.allowedActions.includes(action))
		deny("disposition_denied", `the owner allows ${policy.allowedActions.join(", ")}`);
	if (!policy.repairOwners.includes(repairOwner))
		deny("disposition_denied", `a repair owner is one of ${policy.repairOwners.join(", ")}`);
	if (ends > now.getTime() + policy.maxTtlSeconds * 1000)
		deny("disposition_denied", `it may last ${policy.maxTtlSeconds} seconds at most`);
	if (action !== "accept_exception") return;
	if (!results.some(({ status }) => status === "FAIL")) deny("exception_denied", "no rule failed");
	const forbidden = withoutException(results, policy);
	if (forbidden.length) deny("exception_denied", `not for ${forbidden.join(", ")}`);
}

interface Observed {
	summary: { passRate: number | null; coverage: number | null };
}
/** A rate may be written as a fraction or in percent. */
function numbersWithoutResult({ reason }: Proposal, policy: Policy, observedReport: Observed) {
	const { passRate, coverage } = observedReport.summary;
	const percent = [passRate, coverage].map((rate) => rate !== null && Number((rate * 100).toPrecision(12)));
	return unsupportedNumbers(reason, JSON.stringify([observedReport, policy, percent]));
}

/** The separate record of what is proposed, beside the result as it was observed. */
export const disposition = <Report extends Observed>(proposal: Proposal, policy: Policy, observedReport: Report) => ({
	version: "0.1.0" as const,
	proposal,
	/** Numbers of the reason that stand in no result. The reviewer has to know that nobody measured them. */
	unsupportedNumbers: numbersWithoutResult(proposal, policy, observedReport),
	policy,
	observedReport,
	approvalAllowed: false as const,
	professionalCertification: false as const,
	sourceCorrection: false as const,
});
