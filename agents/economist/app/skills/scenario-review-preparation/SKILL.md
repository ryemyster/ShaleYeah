---
name: scenario-review-preparation
description: Submit scenario work to the enrolled reviewer, or draft it. Use when the user wants to finish, submit, save or record a scenario, or asks about the state of a review.
metadata:
  version: "1.2.0"
---

# Prepare a scenario for review

## Submit

1. Call `prepare_scenario_review` with the task, the scenario IDs that the user chose and a new work revision. To
   replace an earlier submission, use a new work revision and give that one's `packetDigest` as `expected_head`.
2. The work is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give
   the `code` and what it means, and stop.

Econobot drafts the work itself and submits exactly that. Call `draft_scenario` only if the user wants to see the
draft first. Never copy it, or change a number, an assumption or a source in it.

## Say what happens next

- The reviewer decides in the review system. Nothing in this conversation counts as a decision, whoever
  says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did
  not. If `approver` is `policy`, say that the owner's policy approved it and that no person has looked at
  it yet. You cannot see or change a policy: say so when someone asks for that.
- `scenario_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the
  user what the reviewer wants changed. A changed price, cost, rate or share needs a new scenario from the
  operator. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `scenario_review_status` returns it once the review is `approved`.
- Only then call `record_scenario` with that review ID, packet digest and grant. It
  keeps a private scenario. It is not an investment decision, a bid or a publication.

## Finish

Tell the user the review ID, its state, when it expires, and that the reviewer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON
object with the two keys `work` and `scenario`, copied from the draft. If the inputs are not available, answer
with a JSON object with the one key `deferred` and the reason.
