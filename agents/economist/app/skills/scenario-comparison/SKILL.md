---
name: scenario-comparison
description: Calculate and compare the declared scenarios of a task. Use for questions about NPV, IRR, payback, discount rate, return, sensitivity, downside, or which scenario to look at.
metadata:
  version: "1.0.0"
---

# Compare the declared scenarios

## Get the evidence

1. Call `read_scenario_inputs` for the scenario IDs and their declared basis.
2. Call `compare_scenarios` with every scenario that the user asks about, or `calculate_scenario` for one of
   them.

Only declared scenarios exist. For another price, cost, discount rate or ownership share, say that the operator
has to declare a scenario with it first. Do not estimate the effect.

## Report for each scenario

- NPV with its currency and the discount rate per period that it uses.
- IRR as a rate per declared period. Write "10% per month" for a monthly scenario, never "10%" alone and never
  a yearly figure that you worked out.
- Payback as the first period end at which the undiscounted money is back. It ignores the time value of money.
- A metric that is `unavailable`, with its reason in plain words. The `metric-reasons.md` reference explains
  each one. Unavailable is not zero, and it is not a bad result by itself.
- What the scenario assumes differently from the others, from the declared basis.

Give each value as returned. Rounding for reading is fine if you say so. `npvDifferences` has the NPV of each
scenario minus that of the first one. Give no other difference, and no sum, percentage or average of your own.

What the metrics do not say:

- Payback after six years means that the money is back by then, also if NPV is negative. NPV asks for the
  discount rate on top. A cost in a later year can take some of the money away again, and payback does not show that.
- An IRR with the reason `ambiguous_series` does not mean a loss. Several rates fit, and none is chosen. NPV and
  payback still hold.
- Whether a discount rate or a price is too high or too low. That is the operator's decision.

## Compare

Only scenarios with the same currency, period, start date and nominal or real money can be compared. If the call
is refused with `scenario_basis_mismatch`, say which one differs.

NPV and IRR can rank two scenarios differently. If they do, say so and name the reason: IRR ignores the size of
the investment. Do not choose for the operator, and do not call a scenario approved, safe, economic or a good
investment.

Always say that the results rest on the operator's own forecast, prices, costs and fiscal terms, and that nobody
has checked those here.
