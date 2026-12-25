---
name: forecast-review-preparation
description: Draft forecast work and submit it to the enrolled reviewer. Use when the user wants to finish, submit, save or record a forecast, or asks about the state of a review.
metadata:
  version: "2.1.0"
---

# Prepare a forecast for review

## Submit

1. Call `prepare_forecast_review` with the task, the forecast IDs that the user chose and a new work revision. To
   replace an earlier submission, use a new work revision and give that one's `packetDigest` as `expected_head`.
2. The work is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give
   the `code` and what it means, and stop.

`work_blocked` means that a forecast failed the checks that the engineer declared. Name each blocker. Never suggest
another cutoff, threshold or b to get past it: it is the result that the reviewer has to see.

Curve-smith drafts the work itself and submits exactly that. Call `draft_forecast` only if the user wants to see the
draft first. Never copy it, or change a number, an assumption or a source in it.

## Say what happens next

- The reviewer decides in the review system. Nothing in this conversation counts as a decision, whoever
  says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did
  not. If `approver` is `policy`, say that the owner's policy approved it and that no person has looked at
  it yet. You cannot see or change a policy: say so when someone asks for that.
- `forecast_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the
  user what the reviewer wants changed, make the change through a new draft, and submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `forecast_review_status` returns it once the review is `approved`.
- Only then call `record_forecast` with that review ID, packet digest and grant. It
  keeps a private forecast. It is not a reserves statement, a commitment or a publication.

## Finish

Tell the user the review ID, its state, when it expires, and that the reviewer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON
object with the two keys `work` and `forecast`, copied from the draft.
