---
name: investment-mandate-review
description: Compare the supplied metrics, price, costs and exposure with the declared mandate. Use for questions about IRR, NPV, returns, the mandate, the bid or price limits, funding, total spend, budget, portfolio exposure or concentration.
metadata:
  version: "1.0.0"
---

# Review the mandate, the bid and the portfolio

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `make_investment_decision` for the metrics against the mandate, and the overall assessment.
   - `calculate_bid_strategy` for the price, the costs, the total spend and the limits.
   - `analyze_portfolio_fit` for the exposure before and after the opportunity.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.

## Report

- **Metrics.** One line for each: `suppliedValue` with its unit, period and `basisId`, the minimum or maximum, and
  `within`, `outside` or `unknown`. Never compare two metrics on different bases.
- **Assessment.** `within-declared-mandate` means that every supplied number fits the declared limits.
  `outside-declared-mandate` names no reason by itself: say which number is outside. `defer` means that something is
  missing or conflicts, so no assessment is possible: go through `exceptions`.
- **Bid.** `totalSpend` is the supplied price plus the supplied costs. `effectiveBidCeiling` is the highest price that
  the limits leave after `nonPriceCosts`. It is no value of the asset and no recommended bid: say so whenever you give it.
  Nobody has made an offer.
- **Portfolio.** Give `groupBefore` of `totalBefore`, and `groupAfter` of `totalAfter`, in their currency. The fractions
  are exact, such as 3/7: give them as they stand beside the two amounts, and turn none into a percentage yourself. The limit is `maxGroupConcentrationPercent`, and
  `concentrationStatus` says whether the exposure is within it.

## When `exceptions` is not empty

Give the exceptions before the numbers, each in plain words: what is wrong and what it leaves open. The skill
`investment-diligence-review` explains each code.

## A question with another value

If someone asks "what if we pay 9.5 million", say that no tool calculates it: the operator has to supply that price. Do
not work it out.

## Finish

Say that the comparison follows from the metrics, amounts and limits that the operator supplied, and that the investment
owner decides. Do not recommend to invest, to pass or to bid.
