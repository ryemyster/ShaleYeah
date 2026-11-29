#!/usr/bin/env node

/**
 * Research MCP Server
 * Scientius Researchicus - Master Intelligence Gatherer
 *
 * Tools: conduct_market_research, analyze_competition
 * Domain logic lives in src/tools/market-research.ts and src/tools/competitive-analysis.ts.
 */

import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { type MCPServer, normalizeIdentifier, runMCPServer, ServerFactory, type ServerTemplate } from "@shaleyeah/sdk";
import { competitionInputSchema, performCompetitiveAnalysis } from "./tools/competitive-analysis.js";
import { marketResearchInputSchema, performMarketResearch } from "./tools/market-research.js";
import type { ResearchHost } from "./tools/research-evidence.js";

export { performCompetitiveAnalysis } from "./tools/competitive-analysis.js";
export { performMarketResearch, synthesizeResearchWithLLM } from "./tools/market-research.js";
export type { ResearchHost, ResearchResult } from "./tools/research-evidence.js";

export function createResearchTemplate(host: ResearchHost = {}): ServerTemplate {
	return {
		name: "research",
		description: "Market Intelligence & Research MCP Server",
		persona: {
			name: "Scientius Researchicus",
			role: "Master Intelligence Gatherer",
			expertise: [
				"Web research and data collection",
				"Competitive intelligence analysis",
				"Market trend identification",
				"Technology scouting and assessment",
				"Industry report synthesis",
			],
		},
		directories: ["research", "competitive", "markets", "technology", "reports"],
		tools: [
			ServerFactory.createAnalysisTool(
				"conduct_market_research",
				"Collect cited source excerpts and unverified interpretation; expose gaps without inventing market data",
				marketResearchInputSchema,
				async (args) => {
					const research = await performMarketResearch(args, host);

					if (args.outputPath) {
						await fs.writeFile(args.outputPath, JSON.stringify(research, null, 2), { mode: 0o600 });
					}

					return research;
				},
			),
			ServerFactory.createAnalysisTool(
				"analyze_competition",
				"Collect source-reported competitor excerpts; unsupported activities, strategy and threat remain unknown",
				competitionInputSchema,
				async (args) => {
					const rawRegion = args.region;
					const analysis = await performCompetitiveAnalysis(args, host);
					const normalizedRegion = normalizeIdentifier(rawRegion);
					const matchInfo =
						analysis.topic !== "Research request" && normalizedRegion !== rawRegion ? { normalizedRegion } : {};

					if (args.outputPath) {
						await fs.writeFile(args.outputPath, JSON.stringify(analysis, null, 2), { mode: 0o600 });
					}

					return { ...analysis, ...matchInfo };
				},
			),
		],
	};
}

// Create the server using factory
export const ResearchServer = ServerFactory.createServer(createResearchTemplate());
export default ResearchServer;

// Run server if called directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const server = new (ResearchServer as unknown as new () => MCPServer)();
	runMCPServer(server);
}
