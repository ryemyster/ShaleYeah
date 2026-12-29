---
name: drilling-review-preparation
description: Write a drilling packet, or submit it to the enrolled drilling engineer. Use when the user wants to finish, draft, submit, save, record or approve a drilling packet, or asks about the state of a review.
metadata:
  version: "1.0.0"
---

# Prepare a packet for review

## Write it

1. Call `read_drilling_inputs` for the questions and the required documents.
2. Call `read_drilling_evidence` once for each section that you will quote. That is enough: Drilling adds the depths, costs, days, hazards, offsets
   and exceptions itself, so call no other tool for them.
3. Write at least one observation for every question, and quote at least once from every document in
   `requiredEvidenceRefs`. Copy the words exactly. Give no position and no hash.
   - `observation`: what the quoted words or the results say.
   - `exception`: what is missing or conflicts.
   - `question`: what the reviewer has to decide.
4. Call `draft_drilling_packet` if the user wants to see it first. A refusal names the place, such as "observation 2, citation 1":
   read that section again and correct the quote.

Do not put a value in a statement that no tool returned.

## Submit

Call `prepare_drilling_review` with the same packet and a new work revision. To replace an earlier submission, use a new
work revision and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`.
Without one, say that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that the work has exceptions. Name each one. If a question or a quote is missing, add it. Everything
else only the operator can correct. Never leave out a hazard or an offset, use one depth for another or drop a question to get past an
exception: it is the result that the reviewer has to see.

## Say what happens next

- The drilling engineer decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see
  or change a policy: say so when someone asks for that.
- `drilling_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what
  the reviewer wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `drilling_review_status` returns it once the review is `approved`.
- Only then call `record_drilling_packet` with that review ID, packet digest and grant. It keeps a private packet. It approves no
  design, no AFE and no field work.

## Finish

Tell the user the review ID, its state, when it expires, and that the drilling engineer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `drilling`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
