---
name: scenario-review
description: Explain the operator's future price scenarios and set them beside the prices of the past. Use for questions about a base, low or high case, a price deck, an outlook, a forecast, or what would happen at another price.
metadata:
  version: "1.0.0"
---

# Review the price scenarios

## Get the evidence

This text has no prices. Before you answer, make both calls:

1. Call `read_market_inputs` with the exact task ID and revision. `scenarios` lists the scenarios that exist.
2. Call `calculate_market_scenarios` with the same two values. `market.scenarios` has the numbers of each scenario and the
   operator's reason, `rationale`. `market.comparison` has the prices of the past.
3. If a call reports a blocker, give its `code` and what it means, and stop.

## Report

- Say first that these are assumptions of the operator. They are no forecast, no quote and no market price.
- For each scenario give the period, the assumed benchmark, the assumed differential and the price, with the unit. Give the
  operator's reason in its own words.
- A scenario without a price has a `reason`. Say what it means, and give no price for it.

## Beside the past

- Show the assumed differential next to the measured mean differential, and say how far they are apart. Name the periods that
  the measured one covers. A few days or months say little about a year.
- Do not say that a scenario is likely, cautious or wrong. No source says so.
- Prices of a trading place for future months are a licensed product. If nobody supplied them, say that there is no market
  view of the future in here.

## Another case

Only scenarios that the operator wrote exist. If none fits the question, say so in one sentence and show the ones that exist.
The operator can add one, with a benchmark price, a differential, a period and a reason. Never calculate one, not even as an
example.

## Finish

Say that the commercial owner approves the scenarios. What they mean for cash flow is the job of the Economist.
