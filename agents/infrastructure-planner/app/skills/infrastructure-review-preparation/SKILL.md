---
name: infrastructure-review-preparation
description: Write an infrastructure packet, or submit it to the enrolled planning owner. Use when the user wants to finish, draft, submit, save, record or approve an infrastructure packet, or asks about the state of a review.
metadata:
  version: "1.0.0"
---

# Prepare a packet for review

## Write it

1. Call `read_infrastructure_inputs` for the questions and the required documents.
2. Call `read_infrastructure_evidence` once for each section that you will quote. That is enough: Infrastructure adds the headroom, quoted totals, layers, requirements
   and exceptions itself, so call no other tool for them.
3. Write at least one observation for every question. Each one is an exact quote and nothing else: the question, the
   document with its revision, the section and the words. A question lists its `requiredEvidenceRefs`: quote from each
   of them, one observation for each quote. Copy the words exactly. Give no position and no hash.
   Your own words go into `summary`. Nobody has checked it, so put no capacity, cost or permit state into it that no tool
   returned.
4. Call `draft_infrastructure_packet` if the user wants to see it first. A refusal names the place, such as "observation 2":
   read that section again and correct the quote.

## Submit

Call `prepare_infrastructure_review` with the same packet and a new work revision. To replace an earlier submission, use a new
work revision and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`.
Without one, say that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that the work has exceptions. Name each one. If a question or a quote is missing, add it. Everything
else only the operator can correct. Never leave out a layer or a requirement, use rated capacity for available or drop a question to get past an
exception: it is the result that the reviewer has to see.

## Say what happens next

- The planning owner decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. A packet with a requirement that is under review, blocked or unknown
  always waits for a person. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see
  or change a policy: say so when someone asks for that.
- `infrastructure_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what
  the reviewer wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `infrastructure_review_status` returns it once the review is `approved`.
- Only then call `record_infrastructure_packet` with that review ID, packet digest and grant. It keeps a private packet. It approves no
  route, buys nothing and files nothing.

## Finish

Tell the user the review ID, its state, when it expires, and that the planning owner now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `infrastructure`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
