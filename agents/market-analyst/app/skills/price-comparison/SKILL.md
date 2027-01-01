---
name: price-comparison
description: Compare what the operator was paid with a benchmark or a regional average, and explain the difference. Use for questions about realized prices, differentials, basis, gas units and heat content, or why a price or a month is missing or does not count.
metadata:
  version: "1.1.0"
---

# Compare prices

## Get the evidence

Call `calculate_market_scenarios` with the exact task ID and revision, also if an earlier answer in this conversation seems to have the
number. Take every price, average and difference from there. Never convert a unit, take an average or fill a month yourself.
`read_market_inputs` says what each series is, where it is from and when it was published.

If a call reports a blocker, give its `code` and what it means. The `refusals.md` reference explains the codes. Do not try again
unless the result says `retryable`.

## Report

- If `whatIsWrong` is not "none", the comparison is not complete: say that before you give any number.
- Say first how much less or more the operator was paid than the benchmark, as `onAverage` or the line of a month in `prices` says it.
  Name the benchmark, the periods and the unit.
- Name what each price is. A benchmark is the price at a trading place, and a regional average covers all producers of a region. Never
  call one the other, or the operator's price.
- For what others in the region were paid, give `inTheRegion` in its words, also the month that is missing.
- If there is a `conversion`, say that the price was converted, and with whose heat content. A published one describes gas that consumers
  receive, not gas at the well.
- Give the date of the comparison, `asOf`. A price after it is not in here.

## Why there is a difference

Give `whyTheyDiffer` in its words. That others in the region were paid less than the benchmark too is a comparison and no cause. Transport,
quality, contract terms and fees can each move a price, but name one only if a supplied source does.

## What is missing

A period without a price stays a gap. Say which one, and never use the month before, another region or a typical value.

## Finish

Say that these are the supplied prices of the past, and that the commercial owner decides what they mean. Never predict a price, and
never say that a price is fair or that someone should buy, sell or hedge.
