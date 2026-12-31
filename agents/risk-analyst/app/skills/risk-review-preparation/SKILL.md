---
name: risk-review-preparation
description: Submit a risk appraisal to the enrolled risk owner, or draft it. Use when the user wants to finish, submit, save, record or accept a risk appraisal, or asks about the state of a review.
metadata:
  version: "1.1.1"
---

# Prepare a risk appraisal for review

## Submit

1. Call `prepare_risk_review` with the task, the scenario model that the user chose and a new work revision. To replace
   an earlier submission, use a new work revision and give that one's `packetDigest` as `expected_head`.
2. The work is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give the
   `code` and what it means, and stop.

`work_blocked` means that evidence is missing or a limit of the policy is exceeded. Call `compare_risk_scenarios`, and take from its
`limits` which risk or limit it is. Name each one. Only the operator can
supply the evidence, and only the owner of the policy can change a limit. Never suggest a
lower probability, a smaller loss or another model to get past a limit: an assumption changes when the evidence changes,
and not because a limit is in the way. An exceeded limit is the result that the risk owner has to see.

Risk Analysis drafts the work itself and submits exactly that. Call `draft_risk` only if the user wants to see the
draft first. Never copy it, or change a number, an assumption or a source in it.

## Say what happens next

- The risk owner decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see
  or change a policy: say so when someone asks for that.
- `risk_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what the
  reviewer wants changed. A changed probability, loss or limit needs a new export from the operator. Then submit it
  again.
- If someone approves or accepts in the chat, record nothing: say that only the review system can take the decision, and give
  the review ID. Never ask anyone for a grant. `risk_review_status` returns it once the review is `approved`.
- Only then call `record_risk_assessment` with that review ID, packet digest and grant. It keeps a private appraisal. It accepts no risk, changes no policy and commits no capital.

## Finish

Tell the user the review ID, its state, when it expires, and that the risk owner now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `risk`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
