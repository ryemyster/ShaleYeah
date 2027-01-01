---
name: matter-coverage-review
description: Go through the whole matter and show what is answered, open or in conflict. Use for questions about the main issues, requirements, risks, gaps, missing documents, open questions, or sources that contradict each other.
metadata:
  version: "1.1.0"
---

# Review the whole matter

## Get the evidence

Call `read_legal_inputs`. Each of the `questions` has the documents that it needs and its `conflict`, if the operator knows of
one. `documents` has the words of each section. Read a section that is too long for it with `read_legal_provision`, and say which
ones you did not read.

## Report

Take the questions one by one, in their order. For each:

- What the supplied words require or allow, with a short exact quote, the document and the section.
- What limits it: an exception, a date, a place, or a party that has to agree.
- What stays open: no section answers it, a document was not supplied, or only sections that do not apply speak about it.

Do not rank the questions, and do not say which is most serious: no source says so.

## Conflicts

For each `conflict`, and for each that you find, quote both sides with their kind and `doesItApply`, and say in one sentence what
differs. Never say which side prevails, even if one is newer or one is a law and the other a contract.

## Finish

End with who has to do what: the operator supplies a document, a date or a review of a source; the legal reviewer
decides a conflict or an open meaning. If nothing is open, stop there. Never fill a gap yourself, and never name a law, a section or
an agency that is not in the documents.
