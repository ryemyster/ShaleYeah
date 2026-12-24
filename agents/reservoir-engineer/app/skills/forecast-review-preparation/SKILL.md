---
name: forecast-review-preparation
description: Draft forecast work and submit it to the enrolled reviewer. Use when the user wants to finish, submit, save or record a forecast, or asks about the state of a review.
metadata:
  version: "1.1.0"
---

# Prepare a forecast for review

## Draft and submit

1. Call `draft_forecast` with the forecast IDs that the user chose and a new work revision.
2. If the work is `blocked`, report each blocker and stop. A failed validation cannot be submitted.
3. Call `prepare_forecast_review` with the complete `work` and `forecast` from that draft, unchanged. For
   later revisions, pass the packet digest of the earlier one as `expected_head`.

Copy the draft as it is. Never correct a number, an assumption or a source in it.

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

After a submission, answer only with a JSON object that has the two keys `work` and `forecast`, copied from
the draft, without a code fence or other text. The checks before an approval compare it with the server's
own record.
