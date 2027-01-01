import assert from "node:assert/strict";
import { test } from "node:test";
import { marketEmployeeTools as employeeTools } from "../src/employee-tools.js";
import { employeeFixture, who } from "./fixtures/employee.js";

/** What a tool returns differs from tool to tool, so a test reads it as it comes. */
type Shown = Awaited<ReturnType<ReturnType<typeof employeeTools>[number]["handler"]>>;
type Six = ReturnType<typeof employeeFixture>["sixMonths"];

/** The tools on six months of oil prices, whose regional average lacks September. `change` edits the data before it is read. */
function market(change: ((six: Six) => void) | null = () => {}) {
	const f = employeeFixture();
	if (change) {
		change(f.sixMonths);
		f.useSixMonths(new Date("2026-11-20T18:00:00.000Z"));
	}
	const tools = employeeTools({ service: f.service, localPrincipal: who });
	const view = async (name: string): Promise<Shown> => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return (await tool.handler(tool.inputSchema.parse({ taskRef: f.ref() }))).analysis;
	};
	return { f, view };
}
const calculated = (change?: (six: Six) => void) => market(change).view("calculate_market_scenarios");

test("each month says how much less the operator was paid, and than what", async () => {
	const shown = await calculated();
	assert.equal(
		shown.prices[0],
		"2026-05: the operator was paid 58.90, 5.30 less than the benchmark wti-cushing (64.20) and 1.20 less than the regional average state-first-purchase (60.10)",
	);
	assert.equal(
		shown.prices[4],
		"2026-09: the operator was paid 58.10, 5.70 less than the benchmark wti-cushing (63.80). No regional average was published",
	);
	// Negative numbers with long names were read the other way round: "you are paid more than the average".
	assert.doesNotMatch(JSON.stringify({ ...shown, sourceArtifacts: [] }), /-\d+\.\d|operatorMinusRegion|differential"/);
	assert.match(shown.unit, /^USD\/bbl, rounded/);
	assert.match(shown.asOf, /^2026-11-20.*no later price/i);
	assert.equal(shown.whatIsWrong, "none");
});

test("the average price is there, because nine of ten answers made one up", async () => {
	const { onAverage } = await calculated();
	assert.equal(
		onAverage,
		"Over these 6 months the operator was paid 58.97 on average. That is 5.82 less than the benchmark",
	);
	const gap = await calculated(({ series }) => {
		series.series[1].observations.splice(2, 1);
	});
	assert.match(
		gap.onAverage,
		/^There is no average price and no average difference, because a price is missing for 2026-07/,
	);
	assert.match(gap.prices[2], /^2026-07: the operator has no price\. The benchmark wti-cushing was 67\.40/);
	assert.match(
		JSON.stringify(gap.whatIsWrong),
		/At least one period has no price on one side \(incomplete_period_coverage\)/,
	);
});

test("whether others were paid the same is a sentence, with the month that is missing", async () => {
	const { inTheRegion } = await calculated();
	assert.match(
		inTheRegion,
		/^Others in DJ Basin were not paid the same\. In each of the 5 months with a published average they were paid more than the operator, by 1\.20 to 2\.20\. No average was published for 2026-09, so there is no average difference/,
	);
	assert.match(inTheRegion, /average of all producers, and no price of a single one$/);
	const full = await calculated(({ series }) => {
		series.series[2].observations.splice(4, 0, { period: "2026-09", value: 57.1 });
	});
	assert.match(
		full.inTheRegion,
		/They were paid more in 5 months and less in 1, between 2\.20 more and 1\.00 less\. On average 1\.22 more\./,
	);
	const alone = await calculated((six) => {
		delete (six.mandate as { regionalSeriesId?: string }).regionalSeriesId;
	});
	assert.match(alone.inTheRegion, /^It is unknown what others in DJ Basin were paid/);
	assert.doesNotMatch(alone.prices[0], /regional/);
});

test("a scenario says what it assumes, and how that compares with what was measured", async () => {
	const { scenarios, whichScenarioIsLikely, whyTheyDiffer, whoDecides, ...rest } = await calculated();
	assert.deepEqual(scenarios[0], {
		scenario: "base",
		period: "2027-01",
		assumes: "The benchmark at 62.00, and the operator 5.50 less. That gives 56.50",
		reasonOfTheOperator: "Close to the last three months",
		besideThePast: "On average the operator was paid 5.82 less than the benchmark, so this difference is 0.32 smaller",
	});
	assert.match(scenarios[1].besideThePast, /this difference is 1\.18 larger$/);
	assert.match(whichScenarioIsLikely, /^It is unknown which scenario is the most likely one/);
	// "WTI at 45" was worked out with a difference of the past, or got the scenario whose own price is 45.
	assert.match(
		rest.ifTheBenchmarkWereAtAnotherPrice,
		/^The scenarios have the benchmark at 62\.00, 52\.00, 74\.00 only\. It is unknown what the operator would get.*has to write a scenario/,
	);
	assert.match(whyTheyDiffer, /^No supplied source says why/);
	assert.match(whoDecides, /^It is unknown whether to hedge, sell or buy\. The commercial owner decides/);
	const more = await calculated(({ assumptions }) => {
		assumptions.scenarios[0].basisDifferential = 1.5;
	});
	assert.equal(more.scenarios[0].assumes, "The benchmark at 62.00, and the operator 1.50 more. That gives 63.50");
	assert.equal(more.scenarios[0].besideThePast, "On average the operator was paid 5.82 less than the benchmark");
	const missing = await calculated(({ assumptions }) => {
		assumptions.scenarios.splice(0, 1);
	});
	assert.match(
		missing.scenarios[0].assumes,
		/^No price: the mandate asks for a scenario that the operator did not write/i,
	);
});

test("gas in another unit shows the price before the conversion, and whose heat content was used", async () => {
	const shown = await market(null).view("calculate_market_scenarios");
	assert.match(shown.unit, /^USD\/MMBtu/);
	assert.match(shown.prices[0], /the operator was paid \d\.\d{3} \(\d+\.\d+ USD\/Mcf before the conversion\)/);
	assert.match(shown.conversion, /the operator's own heat content/);
});

test("the inputs say what each series is, and what the comparison gives", async () => {
	const shown = await market().view("read_market_inputs");
	assert.deepEqual(
		shown.series.map(({ name, whatItIs }: Shown) => [name, whatItIs]),
		[
			["wti-cushing", "The benchmark, a price at a trading place"],
			["mesa-dj-basin", "What the operator was paid"],
			["state-first-purchase", "A published average of all producers of a region, and not the operator's price"],
		],
	);
	// Answers stopped here, when the prices and the scenarios stood only in the other result.
	const { onAverage, prices, scenarios } = await calculated();
	assert.deepEqual([shown.onAverage, shown.prices, shown.scenarios], [onAverage, prices, scenarios]);
	// "No, because commercialAuthority is false", said an answer to "should we hedge?".
	assert.doesNotMatch(JSON.stringify({ ...shown, sourceArtifacts: [] }), /unreviewed|commercialAuthority/);
});
