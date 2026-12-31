---
name: risk-register-review
description: Go through the risk register and what supports it. Use for questions about the biggest risks, severity, evidence, mitigation, owners, missing categories, past events such as earthquakes, or why an input is blocked.
metadata:
  version: "1.1.0"
---

# Review the risk register

## Get the evidence

1. Call `read_risk_inputs`. It lists the risks with the most severe one first, the limits of the policy, the scenario models and
   what the tables of past events recorded.
2. If a call reports a blocker, give its `code` and what it means for the user. The `blockers.md` reference
   explains each one. Do not try again unless the result says `retryable`, and do not describe what you could
   not read.
3. Call `read_risk_source` only for a detail that the result does not show. Its ID is in `evidenceToRead`, and its
   revision in `sourceArtifacts`. Follow `nextOffset`, and say so if you stopped early.
4. `evidenceSeenByOperatorOnly` cannot be read here: the operator has seen it and only names it. Give its name, and say that you
   have not seen it. That is no gap, and it blocks nothing.

## Report

- Start with the risks that the policy escalates. For each: its ID, what can happen, the consequence, the severity with its
  declared reason, and who has to deal with it (`responsible`).
- Mitigation: say `proposed`, `implemented` or `verified` as declared. Only `verified` with a reference counts as
  mitigated. An implemented measure that nobody checked does not.
- Evidence that is `missing` or `conflicting`, and a severity that is `unknown`. Show both sides of a conflict and
  choose none.
- Categories that the policy requires and the register does not have.

A severity is the operator's judgment, not a calculated number. The register does not say which risk costs
most: that needs the scenario models. If the user asks for it, load the skill `loss-scenario-review`.

## Past events

Do this only if the inputs have `pastEvents`.

- Take the number of events, the period and the lowest and highest value from `recorded`. Never count or average rows yourself.
- Say who published it and as of when, and which risk names it as evidence.
- Past events say what was recorded. Never turn them into a probability, a rate per year or a forecast, and never say
  that a declared weight is right or wrong because of them. A table without an event does not prove that nothing
  happened.

## Finish

If the tool results show a gap, say who has to supply what. If they show none, stop there. Never fill a gap yourself.
