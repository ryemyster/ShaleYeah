import { z } from "zod";
import {
	collectionFields,
	inspectCollectedSources,
	type ResearchHost,
	type ResearchResult,
	runResearch,
} from "./research-evidence.js";
import { type FetchResult, fetchUrl } from "./web-fetch.js";

export interface MarketResearch extends ResearchResult {
	competitiveIntelligence: never[];
	marketTrends: never[];
	priceForecasts: never[];
}
export const marketResearchInputSchema = z
	.object({
		topic: z.string().trim().min(1).max(1000),
		scope: z.enum(["local", "regional", "national", "global"]).default("regional"),
		timeframe: z.enum(["current", "historical", "forecast"]).default("current"),
		...collectionFields,
		outputPath: z.string().min(1).max(4096).optional(),
	})
	.strict();

/** Collect only the supplied URLs, or the documented public defaults when omitted. */
export async function gatherWebIntelligence(_topic: string, sources?: string[]): Promise<FetchResult[]> {
	const urls = sources ?? ["https://www.eia.gov/petroleum/weekly/", "https://www.bakerhughesrigcount.com/"];
	const results: FetchResult[] = [];
	for (const url of urls) {
		try {
			results.push(await fetchUrl(url));
		} catch {
			results.push({ url, text: "", error: "retrieval_failed" });
		}
		// The default collector retains a per-source pause for fair access.
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	return results;
}

/** Raw collection establishes source metadata, never a factual market inference. */
export function extractMarketInsights(webData: FetchResult[], topic: string) {
	const result = inspectCollectedSources(webData, topic);
	return { ...result, findings: [] as string[] };
}

/** Interpret captured sources; unbound content and counts establish no evidence. */
export async function synthesizeResearchWithLLM(
	params: {
		topic: string;
		scope: string;
		sourceRecords?: FetchResult[];
		asOf?: string;
		maxSourceAgeDays?: number;
	},
	host: ResearchHost = {},
): Promise<ResearchResult> {
	return runResearch(
		{
			topic: params.topic,
			scope: params.scope,
			timeframe: "current",
			...(params.asOf === undefined ? {} : { asOf: params.asOf }),
			...(params.maxSourceAgeDays === undefined ? {} : { maxSourceAgeDays: params.maxSourceAgeDays }),
		},
		{ ...host, collect: async () => params.sourceRecords ?? [] },
		gatherWebIntelligence,
	);
}

export async function performMarketResearch(
	args: Record<string, unknown>,
	host: ResearchHost = {},
): Promise<MarketResearch> {
	const parsed = marketResearchInputSchema.safeParse(args);
	const result = await runResearch(
		parsed.success
			? {
					topic: parsed.data.topic,
					scope: parsed.data.scope,
					timeframe: parsed.data.timeframe,
					sources: parsed.data.sources,
					asOf: parsed.data.asOf,
					maxSourceAgeDays: parsed.data.maxSourceAgeDays,
				}
			: null,
		host,
		gatherWebIntelligence,
	);
	return { ...result, competitiveIntelligence: [], marketTrends: [], priceForecasts: [] };
}
