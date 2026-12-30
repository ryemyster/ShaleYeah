/** What an employee gets to see of a calculation. The packet for the review keeps every field as it was calculated. */
import { cents, money, type parseInvestmentInputs, type reconcileInvestment } from "./investment-packet.js";

type Result = ReturnType<typeof reconcileInvestment>;
type Inputs = ReturnType<typeof parseInvestmentInputs>;

/** The packet says "false" to seven kinds of approval. A model read that as "no, we should not buy it". */
const UNDECIDED = {
	investmentDecision: "nobody-has-decided",
	decisionMeaning:
		"Nobody has decided about this investment. Nothing here says that it should be bought, and nothing says that it should not: the enrolled investment owner decides.",
};

function reviews({ specialistReviews }: Result, { corpus }: Inputs) {
	const shown = specialistReviews.map(({ roleId, scope, workRef, reviewStatus, limits, dissent }) => {
		// Checked before: only an approved review of exactly this work has this status.
		const record = corpus.specialists.find((specialist) => specialist.roleId === roleId)?.decision;
		const { reviewer, decidedAt } = (reviewStatus === "unavailable" ? {} : record) as {
			reviewer?: { principalId: string };
			decidedAt?: string;
		};
		const approval = { approvedBy: reviewer?.principalId ?? null, approvedAt: decidedAt ?? null };
		return { roleId, preparedBy: scope.employeeId, workRef, reviewStatus, ...approval, limits, dissent };
	});
	return {
		specialistReviews: shown,
		dissentFrom: shown.filter(({ dissent }) => dissent.length).map(({ roleId }) => roleId),
		reviewMeaning:
			"preparedBy wrote the work, and approvedBy is the person who reviewed it. approved-private-diligence allows its private use, and is no approval of the investment. The limits and the dissent still stand. dissentFrom names every specialist with a dissent.",
	};
}

/** What each limit leaves for the price after the other costs, and which one is the smallest. */
function limitsOf({ bid }: Result) {
	const { nonPriceCosts, bidPriceCeiling, spendCeiling, funding, effectiveBidCeiling } = bid;
	if (effectiveBidCeiling === null) return { leavesForPrice: null, limitedBy: [] };
	const less = (limit: string | null) => money(cents(limit!) - cents(nonPriceCosts!));
	const leavesForPrice = {
		bidPriceCeiling: money(cents(bidPriceCeiling!)),
		spendCeiling: less(spendCeiling),
		funding: less(funding),
	};
	const binding = Object.entries(leavesForPrice).filter(([, left]) => left === effectiveBidCeiling);
	return { leavesForPrice, limitedBy: binding.map(([name]) => name) };
}

/** A share in percent with two decimals, rounded half up. */
function percent(part: string | null, whole: string | null) {
	if (part === null || whole === null || cents(whole) <= 0n) return null;
	return money((cents(part) * 10_000n + cents(whole) / 2n) / cents(whole));
}

/** The plan and the limits as they were declared. The hashes and names that only the server compares are left out. */
export function shownInputs({ plan, policy: { policyRef, maxSourceAgeDays, mandate } }: Inputs) {
	return {
		plan,
		policy: { policyRef, maxSourceAgeDays, mandate },
		inputsMeaning:
			"These are the declared limits and what is required, and no results. The most that can be bid stands in calculate_bid_strategy, because the other costs count too. The metrics against the mandate, and the specialists' reviews, limits and dissent, stand in make_investment_decision. The shares of the portfolio stand in analyze_portfolio_fit.",
	};
}

/** One of the three views, with what its values mean and do not show. */
export const shownViews = {
	decision: (result: Result, inputs: Inputs) => ({
		...UNDECIDED,
		mandateMeaning:
			"The assessment compares supplied numbers with the declared mandate. It rests on mandateChecks and otherChecks together. It is no advice and no approval.",
		mandateAssessment: result.mandateAssessment,
		mandateChecks: result.mandateChecks,
		otherChecks: { price: result.bid.priceStatus, concentration: result.portfolio.concentrationStatus },
		...reviews(result, inputs),
	}),
	bid: (result: Result) => ({
		...UNDECIDED,
		marketValue: "unknown",
		bidMeaning:
			"effectiveBidCeiling is the highest price that all limits allow. leavesForPrice says what each limit leaves for the price after nonPriceCosts, and limitedBy which of them is the smallest. Any price above the ceiling is outside the limits. It is no value of the asset, no recommended bid and no offer. price is the one that the operator supplied.",
		bid: { ...result.bid, ...limitsOf(result) },
	}),
	portfolio: ({ portfolio }: Result) => ({
		...UNDECIDED,
		portfolioMeaning:
			"A share of the declared amounts, on the one valuation basis that the operator named: groupAfter of totalAfter. The percentages are rounded to two decimals, and the fractions are exact. It says nothing about risk, synergy or a market price.",
		portfolio: {
			...portfolio,
			beforePercent: percent(portfolio.groupBefore, portfolio.totalBefore),
			afterPercent: percent(portfolio.groupAfter, portfolio.totalAfter),
		},
	}),
};
