import { z } from "zod";
import { gatherWebIntelligence } from "./market-research.js";
import { collectionFields, type ResearchHost, resultStatus, runResearch } from "./research-evidence.js";

export const competitionInputSchema = z
	.object({
		region: z.string().trim().min(1).max(1000),
		competitors: z.array(z.string().trim().min(1).max(200)).max(32).optional(),
		analysisType: z.enum(["activities", "strategy", "performance", "comprehensive"]).default("comprehensive"),
		timeframe: z.string().trim().min(1).max(1000).default("last 12 months"),
		...collectionFields,
		outputPath: z.string().min(1).max(4096).optional(),
		matchThreshold: z.number().min(0).max(1).optional(),
	})
	.strict();

export async function performCompetitiveAnalysis(args: Record<string, unknown>, host: ResearchHost = {}) {
	const parsed = competitionInputSchema.safeParse(args);
	const result = await runResearch(
		parsed.success
			? {
					topic: `Competitive ${parsed.data.analysisType} evidence for ${parsed.data.region}`,
					scope: parsed.data.region,
					timeframe: parsed.data.timeframe,
					subjects: parsed.data.competitors,
					sources: parsed.data.sources,
					asOf: parsed.data.asOf,
					maxSourceAgeDays: parsed.data.maxSourceAgeDays,
				}
			: null,
		host,
		gatherWebIntelligence,
	);
	const requestedCompetitors =
		parsed.success && result.topic !== "Research request" ? [...new Set(parsed.data.competitors ?? [])] : [];
	const names = [
		...new Set([...requestedCompetitors, ...result.findings.flatMap((item) => (item.subject ? [item.subject] : []))]),
	];
	const competitors = names.map((competitor) => {
		const findings = result.findings.filter((item) => item.subject === competitor);
		if (!findings.length) result.coverageGaps.push({ code: "competitor_not_supported", subject: competitor });
		return {
			competitor,
			identityStatus: "unverified" as const,
			status: findings.length ? "source_reported" : "unavailable",
			activities: findings.map((item) => item.statement),
			strategy: null,
			threatLevel: null,
			findingRefs: findings.map((item) => item.id),
		};
	});
	return { ...resultStatus(result), region: result.scope, requestedCompetitors, competitors };
}
