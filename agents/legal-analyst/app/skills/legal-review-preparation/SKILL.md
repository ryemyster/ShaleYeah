---
name: legal-review-preparation
description: Write a legal memo, or submit it to the enrolled legal reviewer. Use when the user wants to finish, draft, submit, save, record or approve a legal memo, or asks about the state of a review.
metadata:
  version: "1.2.0"
---

# Prepare a legal memo for review

## Write and submit it

1. Call `read_legal_inputs`. It has the questions, the documents that each one needs, the declared conflicts, and the words of each
   section. That is enough.
2. Call `prepare_legal_review` with issues that you write: one for every question, with words from every document that it needs.
   Each one has the name of the question, your statement, the document, the section, and words copied from it. Give no position and no
   hash. `kind` is
   - `requirement`: what the words demand, from a section that applies.
   - `exception`: what they leave out or allow, from a section that applies.
   - `conflict`: sections that disagree. Write one entry for each side.
   - `question`: what the legal reviewer has to decide. It may quote a section that does not apply.
3. If it is refused, the refusal says which issue is wrong or missing, and what exists. Correct it and submit all of them again.

A statement says no more than its quote. If the words do not answer the question, write a `question`, not a requirement.

It is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give the `code` and what it
means, and stop. Use `draft_legal_memo` only if the user wants to see the memo first. A draft is not submitted.

Use a new work revision for every submission. To replace an earlier one, give its `packetDigest` as `expected_head`.

`work_blocked` means that a document is missing that only the operator can supply: name it. Never drop a question or a conflict, or
turn a gap into a requirement, to get past it: it is the result that the reviewer has to see.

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
