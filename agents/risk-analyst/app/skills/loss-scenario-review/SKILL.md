---
name: loss-scenario-review
description: Calculate and compare the declared loss scenarios of a task. Use for questions about expected loss, worst case, P10, P50 or P90, probability of a large loss, which risks occur together, limits of the risk policy, or stress cases.
metadata:
  version: "1.1.0"
---

# Review the declared loss scenarios

## Get the evidence

Call `compare_risk_scenarios`. Without names it calculates every declared model.

Only declared models exist. For another probability, loss, mitigation effect or limit, say that the operator has
to declare a model or a policy with it first. Do not estimate the effect.

## Report for each model

- `loss`: the average (`expected`), the high case (`p90`) and the largest declared loss, each with its currency and what it
  means. No single outcome has to be the average. In reserves, P90 means the low case, so say which one you mean.
- `limits`: each limit that is `exceeded`, with its value and by how much, and then the ones that are `kept`. A severe risk
  without a verified mitigation is no exceeded limit as long as the policy allows it.
- The threshold in "or more" only says what counts as a large loss. It is not a limit, so no model exceeds it.
- `limitations`, as declared. The `results.md` reference explains a blocker of the work, and what the method cannot say.

Give each value as returned. Rounding for reading is fine if you say so.

## Compare models

`comparedWithOthers` says for each model what separates it from another one: the outcomes, their weights and the losses,
and how much more or less each figure is. Give those, and no difference or percentage of your own. Say why a model
differs only in the operator's words, from its `limitations`. If they give no reason, say so.

## Risks that occur together

- `together` says for each pair how often both occur, and whether that is more or less often than by chance.
  `risksAtOnce` says how often no risk, one or more of them happen at once.
- It follows from the declared outcomes. It is not measured, and it does not say that one risk causes the other.
- The loss of an outcome is one total. Never add up the losses of single risks, and do not split a total between them.

## Finish

Always say that the probabilities and losses are the operator's own assumptions, and that nobody has checked them
against real events here. Do not call a risk acceptable, low, safe or covered: that is the risk owner's decision.
