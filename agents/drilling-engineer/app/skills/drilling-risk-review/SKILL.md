---
name: drilling-risk-review
description: Go through the supplied hazards, offset wells and documents. Use for questions about risk, losses, kicks, mitigation, offset wells, a published or agency list of wells, the words of a document, exceptions, or why an input is blocked.
metadata:
  version: "1.0.0"
---

# Review hazards, offsets and documents

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. Call `assess_drilling_risks` with the exact task ID and revision for hazards, offsets, `coverage` and `exceptions`.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.
   The `exceptions.md` reference explains the codes.

## Report

- **Hazards.** For each option: the hazard, its `status`, its `severity` as the operator gave it, the mitigation design and
  who reviewed it. `unknown` is unknown, and neither low nor high. `not-observed` does not mean that it cannot happen.
- **Offsets.** `operator-reviewed` means that the operator checked whether the well applies to this design. `unknown` means
  that nobody did: say that first.
- **Exceptions** in plain words: which option, hazard, well or document, what is wrong, and what it leaves open.
- What is required and missing, from `coverage`.

Give no instruction for a kick, for losses or for any other event on the rig. Say that the operator's well-control
procedures and the engineer decide that.

## What a document says

1. Call `read_drilling_inputs`. It lists every document with its revision, date, kind and sections, and the public records.
2. Call `read_drilling_evidence` for the words of a section. Copy the IDs from that list, and never guess one:
   `evidence_unavailable` means that no such ID exists, not that the document is missing. Follow `nextOffset`, and say so
   if you stopped early.
3. Quote the exact words, and name the document and the section. If the words and a declared value do not agree, show
   both, and choose none.

## Public well records

Do this only if `publicRecords` has a table.

- Say who published it and as of when. Give a row as it was published, with its unit if one is declared. A blank or
  `*****` means that the agency gives no value.
- It is another well. It adds no offset, hazard, cost or day to this design, and does not show that a well applies here.
- To compare it, set the published depth or dates next to the supplied value, both as they are. Spud and total depth dates are
  dates: do not work out a drilling speed. Whether the wells compare, an engineer has to say.
- The table does not explain its codes, such as those for a status. Give a code as it stands, and do not guess what it means.
- `complete` is false if you see only the first rows. Say so.

## Finish

If something is missing, say who has to supply what: the operator a document, or the engineer a decision. Never call a
hazard small or an operation safe.
