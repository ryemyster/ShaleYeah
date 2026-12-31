---
name: scenario-basis-review
description: Check what a scenario assumes and rests on. Use for questions about cash flows, price decks, published prices, costs, ownership, taxes, royalties, dates, currency, or why an input is blocked.
metadata:
  version: "1.1.0"
---

# Review what a scenario rests on

## Get the evidence

1. Call `read_scenario_inputs` with the exact task ID and revision.
2. If a call reports a blocker, give its `code` and what it means for the user. The `blockers.md` reference
   explains each one. Do not try again unless the result says `retryable`, and do not describe what you
   could not read.
3. Call `read_scenario_source` only for a detail that the summary does not show, such as one price or cost.
   Follow `nextOffset`, and say so if you stopped early.

## Report

- For each scenario: its ID, its price, currency, discount rate, start date, and whether the money is nominal or real.
- The cash flows: the first and the last period. Period zero is the start, and not a year or month of its own. A
  negative value is money paid, a positive one money received. They are net: the operator already took off costs,
  royalty and tax.
- The working and revenue interest, as declared.
- Each source with what it is used for (`usedAs`) and its as-of date. Name the oldest one.
- The declared limitations. They are the operator's words, not a finding.
- What nobody has checked: `whatNobodyChecked`, together with the limitations.

## Compare the price deck with published prices

Do this only if the inputs have `publishedPrices`. They hold the latest price of each series and its range. For a
single month, read that source.

- Give the price of the scenario and the published price of the periods that the user asks about, each with its unit,
  date and source. Do not average, inflate or convert them, and give no percentage.
- Two prices that differ are a question for the operator, not an error in the deck. A deck is about the
  future, a published price about the past.
- If the currency, unit or product differs, say that they cannot be compared.

A federal sales table holds totals of all federal leases in a state. It says nothing about the royalty or
price of one lease.

## Finish

Say what the basis can support, and what the operator has to supply or declare. Never fill a gap yourself.
