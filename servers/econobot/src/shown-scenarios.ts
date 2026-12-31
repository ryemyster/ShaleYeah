/** A scenario as the employee reads it. The packet for the review keeps every value as it was calculated. */
import type { calculateCashFlows } from "./cash-flow.js";
import type { EconomicScenarioService } from "./scenario-service.js";

type Returned<Name extends "inspect" | "calculate" | "compare"> = Awaited<ReturnType<EconomicScenarioService[Name]>>;
type Calculated = Returned<"compare">["scenarios"][number];
type Declared = Returned<"inspect">["scenarios"][number];
type Published = Returned<"inspect">["published"][number];
type Economics = ReturnType<typeof calculateCashFlows>;
type Shown = string | { unavailable: string };

/** Asked for the NPV at 60 dollars, a model gave the one of the scenario with 55. */
const HOLDS_FOR =
	"The declared scenarios only, at the price beside each. For another price, cost, discount rate or share there is no result here until the operator declares a scenario with it";
const MOST_PERIODS = 40;
const MOST_PAYMENTS = 6;
/** Up to here every scenario is compared with every other one, and beyond only with the best. */
const MOST_IN_PAIRS = 4;

// Without groups of three digits, a model lost a digit while it copied. Adding 0 turns -0 into 0.
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const small = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const amount = (value: number) =>
	Math.abs(value) < 100 ? small.format(Math.round(value * 100) / 100 + 0) : whole.format(value);
const declaredPercent = (value: number) => `${Number((value * 100).toFixed(4))}%`;
const solvedPercent = (value: number) =>
	`${new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(value * 100)}%`;

const NO_NPV: Record<string, string> = { numeric_range: "The amounts are too large to calculate with" };
const NO_IRR: Record<string, string> = {
	ambiguous_series:
		"There is no single IRR. The cash flow changes between payment and receipt more than once, so several rates can fit, and none is chosen. That says nothing about profit or loss, and NPV and payback still hold",
	no_solution: "There is no IRR. Money goes in one direction only, so no rate brings the NPV to zero",
	indeterminate: "There is no IRR. Every cash flow is zero",
	outside_solver_bounds: "The IRR is outside the rates that are searched",
	nonconvergent: "No rate met the required precision",
};
const NO_PAYBACK: Record<string, string> = {
	no_initial_investment: "Nothing is paid at the start, so there is nothing to get back",
	not_recovered: "The money is not back by the last period, not even without discounting",
	numeric_range: "The amounts are too large to calculate with",
};
const because = (reasons: Record<string, string>, reason = "") => ({ unavailable: reasons[reason] ?? reason });

/** How much more or less NPV a scenario has than another one. Each scenario says it in its own direction: said once, a model turned it
 * around with a number that no tool returned. */
function comparedWith(own: Calculated, other: Calculated) {
	const [value, base] = [own.economics.npv.value!, other.economics.npv.value!];
	const apart = amount(Math.abs(value - base));
	if (apart === "0") return `the same as ${other.reference.id}`;
	const { id } = other.reference;
	const words = `${apart} ${own.economics.currency} ${value > base ? "more" : "less"} than ${id}`;
	if (amount(base) === "0") return words;
	const share =
		base > 0
			? `${solvedPercent(Math.abs(value - base) / base)} of the NPV of ${id}`
			: `no percentage, because the NPV of ${id} is below zero`;
	return `${words} (${share})`;
}

function shownNpv(scenario: Calculated, others: Calculated[]) {
	const { npv, currency, discountRate, periodUnit } = scenario.economics;
	if (npv.value === null) return because(NO_NPV, npv.reason);
	const shown = amount(npv.value);
	const compared =
		shown === "0" ? "as much comes back as" : npv.value > 0 ? "more comes back than" : "less comes back than";
	return {
		amount: `${shown} ${currency}`,
		...(others.length ? { comparedWithOthers: others.map((other) => comparedWith(scenario, other)) } : {}),
		meaning: `Discounted at ${declaredPercent(discountRate)} per ${periodUnit}, ${compared} is paid`,
	};
}

/** With and without discounting: payback alone was given as "yes, it earns its money back" for a scenario with a negative NPV. */
function shownPayback({ payback, npv, cashFlows, discountRate, periodUnit }: Economics) {
	if (payback.value === null) return because(NO_PAYBACK, payback.reason);
	const back = `Without discounting, the money is back at the end of ${periodUnit} ${payback.value}`;
	if (npv.value === null) return back;
	const last = `${periodUnit} ${cashFlows.length - 1}`;
	const isBack = npv.value >= 0 || amount(npv.value) === "0";
	const discounted = isBack ? `it is back by ${last} too` : `it is still not back in ${last}`;
	return `${back}. Discounted at ${declaredPercent(discountRate)} per ${periodUnit}, ${discounted}`;
}

/** The periods in which more is paid than received. They explain an IRR that does not exist, and a payment after the money was back. */
function payments({ cashFlows, currency, periodUnit }: Economics) {
	const out = cashFlows.flatMap((value, period) =>
		value < 0 ? [`${amount(-value)} ${currency} in ${periodUnit} ${period}`] : [],
	);
	const more = out.length - MOST_PAYMENTS;
	return [...out.slice(0, MOST_PAYMENTS), ...(more > 0 ? [`and in ${more} more periods`] : [])].join(", ") || "never";
}

function shownPrice(price: string | null, deck: { id: string }): Shown {
	return (
		price ?? {
			unavailable: `This price deck has other columns or no price for this scenario. Read the source ${deck.id}`,
		}
	);
}

function shownScenario(scenario: Calculated, others: Calculated[] = []) {
	const { reference, price, basis, economics } = scenario;
	const { irr, periodUnit } = economics;
	return {
		scenario: reference,
		price: shownPrice(price, basis.priceDeckRef),
		npv: shownNpv(scenario, others),
		irr: irr.value === null ? because(NO_IRR, irr.reason) : `${solvedPercent(irr.value)} per ${periodUnit}`,
		payback: shownPayback(economics),
		netPayments: payments(economics),
	};
}

/** From the highest NPV to the lowest, without the scenarios that have none. */
const rankedByNpv = (scenarios: Calculated[]) =>
	scenarios
		.filter(({ economics }) => economics.npv.value !== null)
		.sort((a, b) => b.economics.npv.value! - a.economics.npv.value!);

/** Whom a scenario is compared with: every other one, or, among many, only the best. The best has the next one beside it. */
function othersOf(scenario: Calculated, scenarios: Calculated[], ranked: Calculated[]) {
	if (scenarios.length <= MOST_IN_PAIRS)
		return scenarios.filter((other) => other !== scenario && other.economics.npv.value !== null);
	const [best, next] = ranked;
	return [scenario === best ? next : best].filter((other) => other !== undefined);
}

const MEANING_OF_PUBLISHED = "What the market paid, to compare with the price of a scenario. No calculation uses it";
const shownPublished = (published: Published[]) =>
	published.length
		? { publishedPrices: published.map(({ source, prices }) => ({ source, meaning: MEANING_OF_PUBLISHED, prices })) }
		: {};

export function shownCalculation({ taskRef, sourceArtifacts, scenario }: Returned<"calculate">) {
	return { taskRef, holdsFor: HOLDS_FOR, scenario: shownScenario(scenario), sourceArtifacts };
}

export function shownComparison({ taskRef, sourceArtifacts, scenarios, published }: Returned<"compare">) {
	const ranked = rankedByNpv(scenarios);
	return {
		taskRef,
		holdsFor: HOLDS_FOR,
		npvFromHighToLow: ranked.map(({ reference }) => reference.id),
		scenarios: scenarios.map((scenario) => shownScenario(scenario, othersOf(scenario, scenarios, ranked))),
		...shownPublished(published),
		sourceArtifacts,
	};
}

function shownDeclaration({ reference, price, input, basis }: Declared) {
	const { cashFlows, currency, periodUnit, discountRate, inputRef } = input;
	const more = cashFlows.length - MOST_PERIODS;
	return {
		scenario: reference,
		price: shownPrice(price, basis.priceDeckRef),
		discountRate: `${declaredPercent(discountRate)} per ${periodUnit}`,
		start: basis.startDate,
		money: `${currency}, ${basis.nominalReal}. Net to our interest: the operator already took off costs, royalty and tax`,
		workingInterest: declaredPercent(basis.workingInterest),
		revenueInterest: declaredPercent(basis.revenueInterest),
		cashFlows: [
			...cashFlows.slice(0, MOST_PERIODS).map((value, period) => `${periodUnit} ${period}: ${amount(value)}`),
			...(more > 0 ? [`${more} more periods in ${inputRef.id}`] : []),
		],
		limitations: basis.limitations,
	};
}

const ROLES = {
	assumptionsRef: "assumptions",
	forecastRef: "forecast of the volumes",
	priceDeckRef: "price deck",
	costRef: "costs",
	ownershipRef: "ownership",
	taxRoyaltyRef: "tax and royalty",
} as const;

/** What a file is used for. If only some scenarios use it, they are named. "No scenario uses it" was read as "of no use". */
function useOf(source: string, scenarios: Declared[], published: Published[]) {
	if (scenarios.some(({ input }) => input.inputRef.id === source)) return "cash flows";
	const uses = Object.entries(ROLES).flatMap(([key, role]) => {
		const users = scenarios.filter(({ basis }) => basis[key as keyof typeof ROLES].id === source);
		if (!users.length) return [];
		return users.length === scenarios.length
			? [role]
			: [`${role} of ${users.map(({ reference }) => reference.id).join(", ")}`];
	});
	const isPublished = published.some((item) => item.source === source);
	return uses.join("; ") || (isPublished ? "published prices" : "in no scenario. Read it with read_scenario_source");
}

export function shownInputs({ taskRef, sourceArtifacts, scenarios, published }: Returned<"inspect">) {
	return {
		taskRef,
		holdsFor: HOLDS_FOR,
		scenarios: scenarios.map(shownDeclaration),
		...shownPublished(published),
		sources: sourceArtifacts.map(({ artifact, evidence }) => ({
			source: artifact.id,
			asOf: evidence.asOf.slice(0, 10),
			usedAs: useOf(artifact.id, scenarios, published),
		})),
		whatNobodyChecked:
			"The operator declared all of this. Econobot checks that the files belong together, and not whether a forecast, price, cost, share or tax is right",
		howToGetTheirResults:
			"Call compare_scenarios. It calculates NPV, IRR, payback and the differences at once, and nobody has to do anything before",
		sourceArtifacts,
	};
}
