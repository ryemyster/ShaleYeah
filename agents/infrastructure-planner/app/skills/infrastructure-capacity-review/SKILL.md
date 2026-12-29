---
name: infrastructure-capacity-review
description: Explain whether the supplied pipelines and facilities have room for the peak demand of an option, and what the quotes add up to. Use for questions about capacity, headroom, throughput, water handling, facilities, quoted cost, budget, or a comparison of options.
metadata:
  version: "1.0.0"
---

# Review capacity and quoted cost

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `plan_pipeline` for pipelines against the peak demand.
   - `size_facilities` for facilities and water handling against the peak demand.
   - `estimate_costs` for the quoted lines, their total and the budget.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.

## Report

- One line for each option and stream: `availableExact`, `demandExact` and `headroomExact`, with stream and unit.
- `capacity-sufficient` compares two supplied numbers. `capacity-shortfall` has a headroom below zero. `unknown` means that
  no comparison was possible: say why.
- `ratedExact` is what the equipment was built for. Only `availableExact` says what is free, as the operator declared it.
  Nobody has a contract for it, and nothing here says that a connection exists.
- Never add two streams, and never turn one unit into another.
- **Costs.** `total` is the sum of the supplied quotes in `currency`, each rounded to cents. If it is `null`, give
  `knownSubtotal` as a part only, and name the quote that is missing. `budgetExcess` is what lies above the budget. It is
  no complete cost of the project and no approval to buy.

## When `exceptions` is not empty

Give the exceptions before the numbers, each in plain words: which option or document, what is wrong, and what it leaves
open. The skill `infrastructure-constraint-review` explains each code.

## A question with another value

If someone asks "what if production doubles", say that no tool calculates it: the operator has to supply that demand. Do
not work it out.

## Finish

Say that the comparison follows from the demand, capacities and quotes that the operator supplied, and that the planning
owner chooses. Do not recommend an option.
