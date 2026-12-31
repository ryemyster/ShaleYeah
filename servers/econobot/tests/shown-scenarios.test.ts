import assert from "node:assert/strict";
import { test } from "node:test";
import { createEconobotTemplate } from "../src/index.js";
import { fixture, ref, who } from "./fixtures/scenario.js";

/** The tools as the employee calls them, on three made-up scenarios over ten years. */
function tenYears() {
	const f = fixture();
	f.useTenYears();
	const { tools } = createEconobotTemplate({ service: f.service, localPrincipal: who });
	const run = async (name: string, args: object = {}) => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return tool.handler(tool.inputSchema.parse({ taskRef: ref, ...args }));
	};
	return { ...f, run };
}
const all = { scenarioIds: ["base", "low-price", "workover"] };

test("NPV, IRR and payback say what they are, with unit and period", async () => {
	const { run } = tenYears();
	const [base, low] = (await run("compare_scenarios", all)).analysis.scenarios;
	assert.equal(base.npv.amount, "431,807 USD");
	assert.equal(base.npv.meaning, "Discounted at 10% per year, more comes back than is paid");
	assert.equal(base.irr, "15.5% per year");
	assert.equal(low.npv.amount, "-546,221 USD");
	assert.equal(low.npv.meaning, "Discounted at 10% per year, less comes back than is paid");
	assert.equal(low.irr, "2.5% per year");
	// "7" alone was given as "yes, it earns its money back", without a word about the negative NPV.
	assert.equal(
		low.payback,
		"Without discounting, the money is back at the end of year 7. Discounted at 10% per year, it is still not back in year 10",
	);
	assert.equal(
		base.payback,
		"Without discounting, the money is back at the end of year 3. Discounted at 10% per year, it is back by year 10 too",
	);
});

test("an IRR that does not exist says why, and that this is no judgment", async () => {
	const { run } = tenYears();
	const { scenario } = (await run("calculate_scenario", { scenarioRef: { id: "workover", revision: "r1" } })).analysis;
	// Beside the word `ambiguous_series` alone, a model made up an IRR of -43.9%.
	assert.deepEqual(Object.keys(scenario.irr), ["unavailable"]);
	assert.match(scenario.irr.unavailable, /no single IRR/i);
	assert.match(scenario.irr.unavailable, /more than once/);
	assert.match(scenario.irr.unavailable, /says nothing about profit or loss/);
	assert.equal(scenario.netPayments, "3,400,000 USD in year 0, 639,450 USD in year 6");
	assert.match(scenario.payback, /end of year 3\. Discounted at 10% per year, it is still not back in year 10$/);
});

test("the price of the deck stands beside each scenario", async () => {
	const { run } = tenYears();
	const prices = (list: { price: string }[]) => list.map(({ price }) => price);
	const expected = [
		"68 USD per bbl from year 1 to year 10",
		"55 USD per bbl from year 1 to year 10",
		"68 USD per bbl from year 1 to year 10",
	];
	assert.deepEqual(prices((await run("compare_scenarios", all)).analysis.scenarios), expected);
	assert.deepEqual(prices((await run("read_scenario_inputs")).analysis.scenarios), expected);
});

test("a price that changes is given as its first, last, lowest and highest value", async () => {
	const { texts, bind, run } = tenYears();
	const deck = (rows: string, header = "scenarioId,period,price,currency,unit") => {
		texts.set("prices", `${header}\n${rows}\n`);
		bind();
	};
	const base = async () => (await run("read_scenario_inputs")).analysis.scenarios[0].price;
	deck("base,1,70,USD,bbl\nbase,2,52.5,USD,bbl\nbase,3,60,USD,bbl");
	assert.equal(await base(), "70 USD per bbl in year 1 and 60 in year 3, always between 52.5 and 70");
	deck("base,1,70,USD,bbl\nbase,1,3.1,USD,mcf");
	assert.equal(await base(), "70 USD per bbl in year 1; 3.1 USD per mcf in year 1");
	// The columns of a deck are the operator's choice. What the tool cannot read, it says, and calculates all the same.
	for (const unreadable of [
		() => deck("70", "oil"),
		() => deck("other,1,70,USD,bbl"),
		() => deck("base,1,,USD,bbl"),
		() => deck("base,1,70,USD,bbl\nbase,1,71,USD,bbl"),
		() => deck("base,1,70,USD,bbl\nbase,3,70,USD,bbl"),
	]) {
		unreadable();
		assert.deepEqual(await base(), {
			unavailable: "This price deck has other columns or no price for this scenario. Read the source evidence.prices",
		});
	}
});

test("each scenario says how far it is from the others, in its own direction", async () => {
	const { run } = tenYears();
	const { npvFromHighToLow, scenarios } = (await run("compare_scenarios", all)).analysis;
	assert.deepEqual(npvFromHighToLow, ["base", "workover", "low-price"]);
	const [base, low, workover] = scenarios.map(
		({ npv }: { npv: { comparedWithOthers: string[] } }) => npv.comparedWithOthers,
	);
	// Said once and in one direction, "base has 978,028 USD more than low-price" was turned around with a number that no tool returned.
	const none = (id: string) => `no percentage, because the NPV of ${id} is below zero`;
	assert.deepEqual(base, [
		`978,028 USD more than low-price (${none("low-price")})`,
		`508,027 USD more than workover (${none("workover")})`,
	]);
	// Asked for it, a model worked out 102%, 13.2% and 226.5%.
	assert.deepEqual(low, [
		"978,028 USD less than base (226% of the NPV of base)",
		`470,002 USD less than workover (${none("workover")})`,
	]);
	assert.deepEqual(workover, [
		"508,027 USD less than base (118% of the NPV of base)",
		`470,002 USD more than low-price (${none("low-price")})`,
	]);
	const alone = (await run("compare_scenarios", { scenarioIds: ["base"] })).analysis;
	assert.ok(!("comparedWithOthers" in alone.scenarios[0].npv));
});

test("every result says that it holds for the declared scenarios only", async () => {
	const { run } = tenYears();
	const reference = { id: "low-price", revision: "r1" };
	for (const result of [
		await run("read_scenario_inputs"),
		await run("compare_scenarios"),
		await run("calculate_scenario", { scenarioRef: reference }),
	]) {
		// Asked for the NPV at 60 dollars, a model gave the one of the scenario with 55.
		const [first, second] = Object.keys(result.analysis);
		assert.deepEqual([first, second], ["taskRef", "holdsFor"]);
		assert.match(result.analysis.holdsFor, /at the price beside each/);
		assert.match(result.analysis.holdsFor, /another price.*until the operator declares a scenario with it/);
	}
});

test("without names, every declared scenario is compared", async () => {
	const { run } = tenYears();
	const { scenarios } = (await run("compare_scenarios")).analysis;
	assert.deepEqual(
		scenarios.map(({ scenario }: { scenario: { id: string } }) => scenario.id),
		all.scenarioIds,
	);
});

test("many scenarios are compared with the best one, and not each with each", async () => {
	const { current, texts, bind, run } = tenYears();
	const [base] = current.scenarios;
	const names = ["a", "b", "c", "d", "e", "f"];
	current.scenarios = names.map((id) => ({ ...structuredClone(base), id }));
	const rows = names.map((id, index) => `${id},r1,0,-100\n${id},r1,1,${110 + 11 * index}`);
	texts.set("cash-flows", `scenarioId,scenarioRevision,period,netCashFlow\n${rows.join("\n")}\n`);
	texts.set(
		"ownership",
		`scenarioId,workingInterest,revenueInterest\n${names.map((id) => `${id},0.75,0.6`).join("\n")}\n`,
	);
	bind();
	const { npvFromHighToLow, scenarios } = (await run("compare_scenarios")).analysis;
	assert.deepEqual(npvFromHighToLow, [...names].reverse());
	const compared = scenarios.map(({ npv }: { npv: { comparedWithOthers: string[] } }) => npv.comparedWithOthers);
	assert.deepEqual(compared[3], ["20 USD less than f (40% of the NPV of f)"]);
	assert.deepEqual(compared[5], ["10 USD more than e (25% of the NPV of e)"]);
});

test("two scenarios with the same NPV say so", async () => {
	const { texts, bind, run } = tenYears();
	texts.set("cash-flows", texts.get("cash-flows")!.replace("workover,r1,6,-639450", "workover,r1,6,260550"));
	bind();
	const [base] = (await run("compare_scenarios", { scenarioIds: ["base", "workover"] })).analysis.scenarios;
	assert.deepEqual(base.npv.comparedWithOthers, ["the same as workover"]);
});

test("published prices stand beside the declared ones, and are no price deck", async () => {
	const { texts, bind, run } = tenYears();
	const read = async () => (await run("read_scenario_inputs")).analysis;
	// "No scenario uses it" was read as "there is nothing to compare with".
	assert.deepEqual((await read()).publishedPrices, [
		{
			source: "evidence.market-prices",
			meaning: "What the market paid, to compare with the price of a scenario. No calculation uses it",
			prices: ["RWTC, monthly: 59.6 USD per bbl in 2025-11, the latest. Between 59.6 and 71.2 since 2025-01"],
		},
	]);
	// Asked about the market, a model compared the scenarios, found no market price there, and made one up.
	assert.deepEqual((await run("compare_scenarios")).analysis.publishedPrices, (await read()).publishedPrices);
	const header = "period,series,price,currency,unit,frequency";
	texts.set("market-prices", `${header}\n2025-01,A,3,USD,mcf,monthly\n2025,B,-1.5,USD,bbl,annual\n`);
	bind();
	assert.deepEqual((await read()).publishedPrices[0].prices, [
		"A, monthly: 3 USD per mcf in 2025-01",
		"B, annual: -1.5 USD per bbl in 2025",
	]);
	texts.set("market-prices", "commodity,royalty\nOil,100\n");
	bind();
	const other = await read();
	assert.ok(!("publishedPrices" in other));
	assert.equal(other.sources.at(-1).usedAs, "in no scenario. Read it with read_scenario_source");
});

test("the inputs say what was declared, what each file is used for, and what nobody has checked", async () => {
	const { run } = tenYears();
	const { scenarios, sources, whatNobodyChecked, howToGetTheirResults } = (await run("read_scenario_inputs")).analysis;
	const [base, , workover] = scenarios;
	assert.deepEqual(base.scenario, { id: "base", revision: "r1" });
	assert.equal(base.discountRate, "10% per year");
	assert.equal(base.start, "2026-10-19");
	assert.match(base.money, /^USD, nominal\. Net to our interest/);
	assert.deepEqual([base.workingInterest, base.revenueInterest], ["75%", "60%"]);
	// Ungrouped, 1778088 was copied as 177,809, twice.
	assert.deepEqual(base.cashFlows.slice(0, 2), ["year 0: -3,400,000", "year 1: 1,778,088"]);
	assert.equal(base.cashFlows.length, 11);
	assert.equal(workover.cashFlows[6], "year 6: -639,450");
	assert.deepEqual(base.limitations, [
		"No fiscal adviser has checked the tax",
		"The volumes come from one declared forecast",
	]);
	assert.match(whatNobodyChecked, /forecast, price, cost, share or tax/);
	assert.match(howToGetTheirResults, /compare_scenarios/);
	assert.deepEqual(
		sources.map(({ source, usedAs }: { source: string; usedAs: string }) => [source, usedAs]),
		[
			["evidence.cash-flows", "cash flows"],
			["evidence.assumptions", "assumptions"],
			["evidence.forecast", "forecast of the volumes"],
			["evidence.prices", "price deck"],
			["evidence.costs", "costs"],
			["evidence.ownership", "ownership"],
			["evidence.fiscal", "tax and royalty"],
			["evidence.market-prices", "published prices"],
		],
	);
	assert.ok(sources.every(({ asOf }: { asOf: string }) => /^\d{4}-\d{2}-\d{2}/.test(asOf)));
});

test("a long series is cut, and says where the rest is", async () => {
	const { texts, bind, run } = tenYears();
	const long = Array.from({ length: 61 }, (_, period) => `base,r1,${period},${period ? 1000 : -30_000}`);
	const others = texts.get("cash-flows")!.split("\n").slice(12);
	texts.set("cash-flows", ["scenarioId,scenarioRevision,period,netCashFlow", ...long, ...others].join("\n"));
	bind();
	const [base] = (await run("read_scenario_inputs")).analysis.scenarios;
	assert.equal(base.cashFlows.length, 41);
	assert.equal(base.cashFlows.at(-1), "21 more periods in evidence.cash-flows");
});

test("a wrong name is answered with the declared scenarios", async () => {
	const { run } = tenYears();
	// After one wrong name, a model told the person that no scenario was declared.
	for (const id of ["low_price", "scenario.workover", "Low-Price"]) {
		const refused = await run("compare_scenarios", { scenarioIds: [id] });
		assert.equal(refused.blocker.code, "wrong_scenario_name");
		assert.equal(
			refused.error,
			"Call again with the exact name. These scenarios are declared: base (r1), low-price (r1), workover (r1)",
		);
	}
	const { blocker, error } = await run("calculate_scenario", { scenarioRef: { id: "base", revision: "r2" } });
	assert.deepEqual(
		[blocker.code, error],
		[
			"revision_mismatch",
			"Call again with the exact name. These scenarios are declared: base (r1), low-price (r1), workover (r1)",
		],
	);
});

test("scenarios that cannot be compared say what differs", async () => {
	const { current, run } = tenYears();
	current.scenarios[1].basis.nominalReal = "real";
	const { blocker, error } = await run("compare_scenarios", all);
	assert.equal(blocker.code, "scenario_basis_mismatch");
	assert.equal(
		error,
		"Only scenarios with the same currency, period, start and nominal or real money can be compared. base: USD, year, 2026-10-19, nominal. low-price: USD, year, 2026-10-19, real. workover: USD, year, 2026-10-19, nominal",
	);
});

test("a wrong revision of the task, or a source outside it, is answered with what exists", async () => {
	const { run } = tenYears();
	const task = await run("read_scenario_inputs", { taskRef: { id: ref.id, revision: "r2" } });
	assert.match(task.error, /This task has the revision r1/);
	const { tools } = createEconobotTemplate({ service: tenYears().service, localPrincipal: who });
	const read = tools.find(({ name }) => name === "read_scenario_source")!;
	const source = await read.handler(
		read.inputSchema.parse({ sourceRef: { id: "evidence.price-deck", revision: "r1" } }),
	);
	assert.match(source.error, /The sources of this task are: .*evidence\.prices/);
});

test("the draft for the review keeps every value as it was calculated", async () => {
	const { service, run } = tenYears();
	const { scenario } = (await run("draft_scenario", { ...all, revision: "r1" })).analysis;
	const exact = (await service.compare(ref, all.scenarioIds, who)).scenarios;
	assert.equal(scenario.scenarios[0].economics.npv.value, exact[0].economics.npv.value);
	assert.equal(scenario.scenarios[2].economics.irr.reason, "ambiguous_series");
	assert.ok(!JSON.stringify(scenario).includes("per bbl"), "the price is for reading, and no part of the packet");
});
