---
name: scenario-comparison
description: Calculate and compare the declared scenarios of a task. Use for questions about NPV, IRR, payback, discount rate, return, sensitivity, downside, or which scenario to look at.
metadata:
  version: "1.1.0"
---

# Compare the declared scenarios

## Get the evidence

1. Call `compare_scenarios`. Without names it calculates every declared scenario, with the price of each.
2. Call `read_scenario_inputs` for what they assume: discount rate, shares, cash flows and limitations.

Only declared scenarios exist. For another price, cost, discount rate or ownership share, say that the operator
has to declare a scenario with it first. Do not estimate the effect, and do not give the result of a scenario with
another price in its place.

## Report for each scenario

- `npv` with its currency and the discount rate. `meaning` says whether more or less comes back than is paid, and
  `comparedWithOthers` how far it is from the other scenarios.
- `irr` with its period, as returned. Never a yearly figure that you worked out.
- `payback`: when the money is back without discounting, and whether it is back with discounting. Always give both.
- `netPayments`: when more is paid than received. A payment after the payback takes some of the money away again.
- A value that is `unavailable`, with its reason. Unavailable is not zero, and it is not a bad result by itself.
- What the scenario assumes differently from the others, from the declared inputs.

Give each value as returned, and no sum, difference, percentage or average of your own. `npvFromHighToLow` has the
order. Where `comparedWithOthers` gives no percentage, say why, and give the amount.

Whether a discount rate or a price is too high or too low is the operator's decision. The results do not say it.

## Compare

Only scenarios with the same currency, period, start date and nominal or real money can be compared. If the call
is refused with `scenario_basis_mismatch`, say which one differs.

NPV and IRR can rank two scenarios differently. If they do, say so and name the reason: IRR ignores the size of
the investment. Do not choose for the operator, and do not call a scenario approved, safe, economic or a good
investment.

Always say that the results rest on the operator's own forecast, prices, costs and fiscal terms, and that nobody
has checked those here.
