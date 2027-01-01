---
name: provision-review
description: Find and explain what a contract, law, regulation or note says, and whether it applies to the matter. Use for questions about a clause, a requirement, a date, a place, a regulation, or why a source or an input does not count.
metadata:
  version: "1.1.0"
---

# Review a provision

## Get the evidence

Call `read_legal_inputs` before you answer, also if an earlier answer in this conversation seems to have the words. It has the
words of each section, whether it applies and since when.

- A section is only named with its number of characters: call `read_legal_provision`. Follow `nextOffset`, and say so if you
  stopped early.
- To set sections side by side: `compare_legal_sources`.
- A call reports a blocker: give its `code` and what it means. The `refusals.md` reference explains the codes. A name that you got
  wrong does not mean that a document is missing: take one that the refusal lists, and call again.

## Report

- Answer with the exact words, and name the document and the section. Then say in plain words what they say. Keep a number, a date
  and a name as they are written.
- Say what kind of source it is. Never present a contract, a law, guidance and a note of counsel as one another.
- Give `doesItApply` in its words, with the date. It is the operator's statement: say so. A section with "No" is never used for
  what holds now. Never guess a date, and never take a version or the day of the matter for one.
- If the question has a `conflict`, give both sides with their dates, and say that the legal reviewer decides. Never say that
  one replaces the other, even if it is newer.

## What the documents do not say

If no section answers the question, say that first. Then say only which kind of source would, such as "the state's rule on well
bonds", for the operator to supply. Never name a law, a section, an agency or an amount that is not in the documents: you would do it
from memory, nobody here can check it, and it may be old or wrong.

## Finish

Say that this is a reading of the supplied documents, and that the legal reviewer decides what it means for the matter.
Never say that something is legal, allowed, compliant or safe, or that somebody should sign.
