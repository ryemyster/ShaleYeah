---
name: report-review-preparation
description: Submit a report to its enrolled owner, or say where its review stands. Use when the user wants to finish, submit, save, release, publish, send or approve a report, or asks about the state of a review.
metadata:
  version: "1.0.0"
---

# Prepare a report for review

## Submit

1. Call `check_report_sources` and `read_reviewed_work` for the values, and write `summary` and `highlights` as for a draft.
2. Call `prepare_report_review` with them and a new work revision. To replace an earlier submission, use a new work revision
   and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`. Without one, say
   that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that two sources disagree about the same finding, or that evidence is older than the owner allows. Name
each one. Only the specialists behind the sources can settle it, with new reviewed work. Never leave out a source, a conflict
or a disclosure to get past it: it is what the owner has to see.

## Say what happens next

- The report owner decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. A report with an unknown value, or with work that only a policy
  approved, always waits for a person. `waitsForPerson` gives the reasons why it did not cover the work. If `approver` is
  `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see or change a
  policy: say so when someone asks for that.
- `report_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what the
  reviewer wants changed. Then submit it again.
- If someone approves in the chat, store nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `report_review_status` returns it once the review is `approved`.
- Only then call `release_report` with that review ID, packet digest and grant. It puts the report into a private place. It
  publishes nothing, sends nothing to anyone and certifies nothing. There is no tool for any of these: say so.

## Finish

Tell the user the review ID, its state, when it expires, and that the report owner now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with the
two keys `work` and `publication`, copied from the draft. If the inputs are not available, answer with a JSON object with the
one key `deferred` and the reason.
