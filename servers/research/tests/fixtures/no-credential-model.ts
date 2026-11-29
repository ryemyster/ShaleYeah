import { synthesizeResearchWithLLM } from "../../src/tools/market-research.js";

const input = JSON.parse(process.argv[2]);
const result = await synthesizeResearchWithLLM(input, { now: () => new Date(input.asOf) });
process.stdout.write(JSON.stringify(result));
