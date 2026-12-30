---
name: research-coverage-review
description: Say what the permitted documents cover and what they do not. Use for questions about which documents there are, how old or current they are, what is missing, outdated, undated or repeated, whether a question can be answered, or whether sources agree.
metadata:
  version: "1.0.0"
---

# Review the coverage

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call `check_research_coverage`. Call `read_research_inputs` as well if the question
   is about a publisher, the plan or the policy.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read. The `gaps.md` reference explains the codes.

## Report

- **For each question:** which required documents are supplied, when each was published, and `ageInDays` as it stands. It
  counts to the date of the plan, and not to today. `null` means that the date is unknown: say so, and guess none.
- **Status.** `blocked` means that a required document is missing, outdated or has an impossible date, so the packet cannot
  be submitted. `partial` means that something is open that blocks nothing. `ready-for-review` means only that the
  documents are there and dated. It says nothing about whether they are right.
- **Three dates, never mixed:** published, the date of the data, and retrieved. A document that was fetched today is not
  news from today.
- **Repeated sections** have the same words. The same report twice is no second confirmation.
- **Disagreements.** `disagreements` lists only what the operator declared. `sourcesAgree` is `unknown`, because nobody has
  compared what the documents say. Do not call the sources consistent.

## Finish

Say what the operator has to supply: which document, which date or which newer revision. Do not say how likely an answer is.
