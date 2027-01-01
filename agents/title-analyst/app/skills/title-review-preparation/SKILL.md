---
name: title-review-preparation
description: Write a title packet, or submit it to the enrolled title reviewer. Use when the user wants to finish, draft, submit, save, record or approve a title packet, or asks about the state of a review.
metadata:
  version: "1.2.0"
---

# Prepare a title packet for review

## Write and submit it

1. Call `read_title_inputs`. It has the questions, the instruments, and the words of each section. That is enough: Title adds
   the shares, the burdens, the lease terms, the chain and the exceptions itself.
2. Call `prepare_title_review` with observations that you write: one for every question, and at least one from
   every required instrument. Each one has the name of the question, your statement, the instrument, the section, and words copied from
   it. Give no position and no hash. `kind` is
   - `observation`: what the quoted words or the results say.
   - `exception`: what is missing or conflicts.
   - `question`: what the reviewer has to decide.
3. If it is refused, the refusal says which observation is wrong and what exists. Correct it and submit again.

It is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give the `code` and what it
means, and stop. Use `draft_title_packet` only if the user wants to see the packet first. A draft is not submitted.

Use a new work revision for every submission. To replace an earlier one, give its `packetDigest` as `expected_head`. Do not put
a share in a statement that no tool returned.

`work_blocked` means that the work is not complete. If a question or a quote is missing, add it yourself. An exception only the
operator can correct: name each one. Never leave out an instrument, change a share or drop a question to get past an
exception: it is the result that the reviewer has to see.

## Say what happens next

- The title reviewer decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it and that no person has looked at it yet. You cannot see
  or change a policy: say so when someone asks for that.
- `title_review_status` shows the state, but not the reviewer's reasons. For `changes-requested`, ask the user what the
  reviewer wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `title_review_status` returns it once the review is `approved`.
- Only then call `record_title_packet` with that review ID, packet digest and grant. It keeps a private packet. It clears
  no title, files nothing and transfers nothing.

## Finish

Tell the user the review ID, its state, when it expires, and that the title reviewer now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `title`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
