---
name: quality-disposition-preparation
description: Propose what to do about defects, or submit that to the enrolled data owner. Use when the user wants to request a repair, defer or accept an exception, waive or ignore a defect, finish, submit, save, record or approve a disposition, or asks about the state of a review.
metadata:
  version: "1.0.0"
---

# Prepare a disposition for review

## Write it

1. Call `read_quality_inputs`. `dispositionPolicy` lists what the owner allows: the actions, the repair owners and the
   longest time.
2. Call `run_quality_tests`. A disposition is always about one kept result.
3. Choose the action:
   - `request_repair`: the producing owner corrects the data. Use it unless someone asked for another one.
   - `defer`: the defect is known, and is decided later.
   - `accept_exception`: work goes on with the defect for a limited time. It is refused for a rule that did not run, and
     for a critical defect unless the owner allows it.
4. The `reason` names the rules and says why. Write only what a result or the user says, and make up no confirmation. Say
   who confirmed something, if somebody did.
5. Call `draft_disposition` if the user wants to see it first. A refusal says what the owner allows.

## Submit

Call `prepare_disposition_review` with the same disposition and a new work revision. To replace an earlier submission, use a
new work revision and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`.
Without one, say that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that a file of the task could not be read, and a reviewer has to see every file. The blocker names it. Only
the operator can supply it or take it out of the task.

Never leave out a defect or a rule that did not run to get past a refusal: it is the result that the reviewer has to see.

## Say what happens next

- The data owner decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. An exception, a critical defect and a rule that did not run
  always wait for a person. `waitsForPerson` gives the reasons why it did not cover the work. If `approver` is `policy`,
  say that the owner's policy approved it and that no person has looked at it yet. You cannot see or change a policy: say so
  when someone asks for that.
- `disposition_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what the
  reviewer wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `disposition_review_status` returns it once the review is `approved`.
- Only then call `record_disposition` with that review ID, packet digest and grant. It keeps a private record. The failed rule
  stays failed: no data is corrected, certified or released.

## Finish

Tell the user the review ID, its state, when it expires, and that the data owner now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with the
two keys `work` and `disposition`, copied from the draft. If the inputs are not available, answer with a JSON object with the
one key `deferred` and the reason.
