---
name: matter-coverage-review
description: Go through the whole matter and show what is answered, open or in conflict. Use for questions about the main issues, requirements, risks, gaps, missing documents, open questions, or sources that contradict each other.
metadata:
  version: "1.0.0"
---

# Review the whole matter

## Get the evidence

1. Call `read_legal_inputs` with the exact task ID and revision. `matter` has the questions. `policy` has the documents that
   each question needs, and the conflicts that the operator knows of.
2. For each question, call `read_legal_provision` for the sections of the documents that it needs. A document that is
   listed as required but is not in `documents` was not supplied: that is a gap.
3. If you cannot read everything, say which sections you did not read.

## Report

Take the questions one by one, in their order. For each:

- What the supplied words require or allow, with a short exact quote, the document and the section.
- What limits it: an exception, a date, a place, or a party that has to agree.
- What stays open: no document answers it, a required one is missing, or only sections that do not apply speak
  about it.

Do not rank the questions, and do not say which is most serious: no source says so.

## Conflicts

- For each conflict that the operator declared, and for each that you find, quote both sides with their kind, date and
  whether they apply.
- Say what differs, in one sentence. Never say which side prevails, even if one is newer or one is a law and the other
  a contract. That is the decision of the legal reviewer.
- If one side does not apply to the matter, say why, and still show it.

## Finish

End with who has to do what: the operator supplies a document, a date or a review of a source; the legal reviewer
decides a conflict or an open meaning. If nothing is open, stop there. Never fill a gap yourself, and never name a law, a section or an agency that
is not in the documents.
