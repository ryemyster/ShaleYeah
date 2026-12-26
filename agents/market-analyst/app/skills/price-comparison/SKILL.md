---
name: price-comparison
description: Compare what the operator was paid with a benchmark or a regional average, and explain the difference. Use for questions about realized prices, differentials, basis, gas units and heat content, or why a price or a month is missing or does not count.
metadata:
  version: "1.0.0"
---

# Compare prices

## Get the evidence

1. Call `read_market_inputs` with the exact task ID and revision. `mandate` has the region, the periods and the unit.
   `series` says for each series what it measures, where, how often and when it was retrieved.
2. Call `calculate_market_scenarios`. `market.comparison` has every price by period and the mean difference. Take every number
   from there. Never convert a unit, take an average or fill a month yourself.
3. If a call reports a blocker, give its `code` and what it means. The `reasons.md` reference explains the codes. Do not
   try again unless the result says `retryable`.

## Report

- Say first how far the operator's price was above or below the benchmark, with the unit, the periods and both places.
  `differential` is the operator's price minus the benchmark, so a negative one means that the operator was paid less.
- Name what each price is. `spot-benchmark` is the price at a trading place such as Cushing or Henry Hub. `realized` is what
  the operator was paid. `regional-average` is what a government published for all producers of a region. Never call one the
  other.
- For gas in Mcf, say that the price was converted, and with whose heat content: the operator's own, or a published average
  for the region. A published one describes gas that consumers receive, not gas at the well.
- Give the date of the comparison, `asOf`. A price after it is not in here.

## Why there is a difference

`comparison.regional`, if it is there, shows whether others in the region were paid less too. `regionMinusBenchmark` is how far
the region is from the benchmark, and `operatorMinusRegion` how far the operator is from the region. A mean is missing if a
month is missing: then give the months, and no mean. That is a comparison and no cause. Transport, quality, contract terms and fees can each move a price, but say so only if a supplied source names them.
If none does, say that the sources do not give the reason, and ask the operator for the statement or the contract.

## What is missing

A month without a price stays a gap. Say which one, and never use the month before, another region or a typical value. If
`blockers` is not empty, the comparison is not complete: say that before you give any number.

## Finish

Say that these are the supplied prices of the past, and that the commercial owner decides what they mean. Never predict a
price, and never say that a price is fair or that someone should buy, sell or hedge.
