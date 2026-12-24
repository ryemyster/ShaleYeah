---
name: loss-scenario-review
description: Calculate and compare the declared loss scenarios of a task. Use for questions about expected loss, worst case, P10, P50 or P90, probability of a large loss, which risks occur together, limits of the risk policy, or stress cases.
metadata:
  version: "1.0.0"
---

# Review the declared loss scenarios

## Get the evidence

1. Call `read_risk_inputs` for the IDs of the scenario models and the limits of the policy.
2. Call `calculate_risk` for one model, or `compare_risk_scenarios` for several.

Only declared models exist. For another probability, loss, mitigation effect or limit, say that the operator has
to declare a model or a policy with it first. Do not estimate the effect.

## Report for each model

- `expectedLoss` with its currency and period. It is the weighted average over all declared states, so no
  single outcome has to be that loss. It is not discounted.
- `lossQuantiles`: in 90% of the declared weight the loss is at most `p90`. So P90 is the high loss here. In
  reserves, P90 means the low case, so say which one you mean.
- `probabilityLossAtOrAbove` with the `lossThreshold` that it belongs to. The threshold only says what counts as a large
  loss. It is not a limit, so no model "exceeds" it.
- `coverage`: which limits are kept and which are exceeded, each next to the limit from the policy. The
  `results.md` reference explains every blocker and unavailable value.
- `dependenceBasis` and the limitations, as declared.

Give each value as returned. Rounding for reading is fine if you say so.

## Compare models

`comparison` has the figures of each model, the limits that it exceeds, and in `minusFirstModel` the difference to the first
one. Give those, in the currency, and no percentage: "82% higher" is a number that no tool returned. Say why a model
differs only in the operator's words, from its `limitations`. If they give no reason, say so.

## Risks that occur together

- `occurrence` is the declared weight of all states in which a risk occurs.
- A positive `correlation` means that two risks occur together more often than if they had nothing to do with each
  other, a negative one less often. It does not mean that they usually occur together, and it is not a percentage. It
  follows from the declared states. It is not measured, and it does not say that one causes the other.
- The loss of a state is one total. Never add up the losses of single risks, and do not split a total between them.

## Finish

Always say that the probabilities and losses are the operator's own assumptions, and that nobody has checked them
against real events here. Do not call a risk acceptable, low, safe or covered: that is the risk owner's decision.
