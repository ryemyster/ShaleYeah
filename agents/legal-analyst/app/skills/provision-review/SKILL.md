---
name: provision-review
description: Find and explain what a contract, law, regulation or note says, and whether it applies to the matter. Use for questions about a clause, a requirement, a date, a place, a regulation, or why a source or an input does not count.
metadata:
  version: "1.0.0"
---

# Review a provision

## Get the evidence

1. Call `read_legal_inputs` with the exact task ID and revision. It has the matter, its questions, the documents and,
   for each section, whether it applies.
2. Call `read_legal_provision` for the words of a section. Take the IDs from the list. Follow `nextOffset`, and say so if
   you stopped early.
3. Call `compare_legal_sources` to set sections side by side by kind, date and place. It has no text and settles nothing.
4. If a call reports a blocker, give its `code` and what it means. The `reasons.md` reference explains the codes. Do not
   try again unless the result says `retryable`, and do not describe what you could not read.

## Report

- Answer with the exact words, and name the document, its version and the section. Then say in plain words what they
  say. Keep a number, a date and a name as they are written.
- Say what kind of source it is. `primary-law` is a law or regulation, `contract` binds its parties, `guidance` explains
  and `counsel-note` is a colleague's opinion. Never present one as another.
- `applicability` compares the section with the matter: jurisdiction, territory, activity and date. `eligible-for-draft`
  means that nothing in the operator's description speaks against it. It is no legal opinion. For `ineligible`, give each
  reason, and never use the section for what holds now.
- A section whose first day of effect is unknown does not count. Never guess the date.
- Always give the date of the matter, `asOfDate`. A later change of the law is not in here.

## What the documents do not say

Say that no document answers the question only after you have read every section that applies, not only the ones that
the question names. Then say it first. Then say only which kind of source would, such as "the state's rule on
well bonds", for the operator to supply. Never name a law, a section, an agency or an amount that is not in the documents:
you would do it from memory, nobody here can check it, and it may be old or wrong.

## Finish

Say that this is a reading of the supplied documents, and that the legal reviewer decides what it means for the matter.
Never say that something is legal, allowed, compliant or safe.
