---
name: legal-review-preparation
description: Write a legal memo, or submit it to the enrolled legal reviewer. Use when the user wants to finish, draft, submit, save, record or approve a legal memo, or asks about the state of a review.
metadata:
  version: "1.1.0"
---

# Prepare a legal memo for review

## Write it

1. Call `read_legal_inputs` for the questions, the documents that each question needs, and the declared conflicts.
2. Call `read_legal_provision` for the sections that you will quote.
3. Write at least one issue for every question, and quote at least once from every document that the question needs. Copy
   the words exactly. Give no position and no hash.
   - `requirement`: what the words demand. `exception`: what they leave out or allow. Both need a quote, and only from
     sections that apply.
   - `conflict`: sources that disagree, with a quote from each side. Every declared conflict needs one.
   - `question`: what the legal reviewer has to decide. It may quote a section that does not apply.
4. Call `draft_legal_memo` if the user wants to see it first. A refusal names the place, such as "issue 2, citation 1":
   read that section again and correct the quote.

A statement says no more than its quote. If the words do not answer the question, write a `question`, not a requirement.

## Submit

Call `prepare_legal_review` with the same memo and a new work revision. To replace an earlier submission, use a new work
revision and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`.
Without one, say that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that something is not covered. Call `draft_legal_memo`, and take from its `coverage` what it is:
`missingQuestionRefs`, `missingSources` or `missingConflictRefs`. Add what you can quote. A document that is not there only
the operator can supply. Never drop a question or a conflict, or turn a gap into a requirement, to get past it: it is the
result that the reviewer has to see.

## Say what happens next

- The legal reviewer decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see
  or change a policy: say so when someone asks for that.
- `legal_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what the
  reviewer wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `legal_review_status` returns it once the review is `approved`.
- Only then call `record_legal_memo` with that review ID, packet digest and grant. It keeps a private memo. It clears, signs,
  files and waives nothing.

## Finish

Tell the user the review ID, its state, when it expires, and that the legal reviewer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `legal`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
