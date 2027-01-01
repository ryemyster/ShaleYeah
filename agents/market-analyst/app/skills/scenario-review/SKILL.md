---
name: scenario-review
description: Explain the operator's future price scenarios and set them beside the prices of the past. Use for questions about a base, low or high case, a price deck, an outlook, a forecast, or what would happen at another price.
metadata:
  version: "1.1.0"
---

# Review the price scenarios

## Get the evidence

This text has no prices. Call `calculate_market_scenarios` with the exact task ID and revision: `scenarios` has each one, with the
operator's reason and how it compares with the past. If a call reports a blocker, give its `code` and what it means, and stop.

## Report

- Say first that these are assumptions of the operator. They are no forecast, no quote and no market price.
- For each scenario give the period, what it `assumes`, and the operator's reason in its own words. A scenario without a price says why:
  give no price for it.
- For the past, give `besideThePast` in its words, and work out no difference yourself. A few days or months say little about a year.
- Do not say that a scenario is likely, cautious or wrong. Asked for the most likely one, give `whichScenarioIsLikely` in its words.
- Prices of a trading place for future months are a licensed product. If nobody supplied them, say that there is no market view of the
  future in here.

## Another case

Only scenarios that the operator wrote exist. For a benchmark at another price, give
`ifTheBenchmarkWereAtAnotherPrice` in its words, and show the scenarios that exist. Never calculate one, not even as an example. A
scenario that gives a certain price is none that assumes this price for the benchmark.

## Finish

Say that the commercial owner approves the scenarios. What they mean for cash flow is the job of the Economist.
