---
name: forecast-review-preparation
description: Draft forecast work and submit it to the enrolled reviewer. Use when the user wants to finish, submit, save or record a forecast, or asks about the state of a review.
metadata:
  version: "2.0.0"
---

# Prepare a forecast for review

## Draft and submit

1. Call `draft_forecast` with the forecast IDs that the user chose and a new work revision.
2. If the work is `blocked`, report each blocker and stop. A failed validation cannot be submitted.
3. Call `prepare_forecast_review` with the same task, forecast IDs and work revision. To replace an earlier
   submission, use a new work revision and give that one's `packetDigest` as `expected_head`.

Curve-smith drafts the work once more and submits exactly that. Never copy the draft or change a number,
an assumption or a source in it. If the submission is refused, say why.

## Say what happens next

- The reviewer decides in the review system. Nothing in this conversation counts as a decision, whoever
  says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did
  not. If `approver` is `policy`, say that the owner's policy approved it and that no person has looked at
  it yet. You cannot see or change a policy: say so when someone asks for that.
- `forecast_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the
  user what the reviewer wants changed, make the change through a new draft, and submit it again.
- Call `record_forecast` only with the review ID, packet digest and grant of a review that is `approved`.
  It keeps a private forecast. It is not a reserves statement, a commitment or a publication.

## Finish

Tell the user the review ID, its state, when it expires, and that the reviewer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON
object with the two keys `work` and `forecast`, copied from the draft.
