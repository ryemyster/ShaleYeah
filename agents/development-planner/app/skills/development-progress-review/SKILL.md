---
name: development-progress-review
description: Go through the reported progress and the documents. Use for questions about what is done, delays against the plan, reported cost, safety or quality, published or agency permit records, the words of a document, exceptions, or why an input is blocked.
metadata:
  version: "1.0.0"
---

# Review progress and documents

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. Call `monitor_development_progress` with the exact task ID and revision for reports, comparisons and `exceptions`.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.
   The `exceptions.md` reference explains the codes.

## Report

- Give the date of the reports, `asOfDate`, first. Say that the operator reported them and that nobody has verified them.
- `unreported` is unknown. Never read it as zero, as not started or as on time. `0/1` percent was reported as zero.
- A delay is in `startVarianceDaysExact` and `finishVarianceDaysExact`, for each option. Above zero is late, below zero is
  early, and `null` means that the report or the plan has no value to compare.
- `knownReportedCostSubtotalExact` adds only the costs that were reported. `completeActualCostExact` and
  `budgetVarianceExact` are `null`: the reports do not show the whole cost, so say that the overall variance is not known.
- Safety incidents, rework, compliance and well success are figures of the operator. Zero reported incidents is no proof
  of safe work.
- **Exceptions** in plain words: which activity or document, what is wrong, and what it leaves open.

## What a document says

1. Call `read_development_inputs`. It lists every document with its revision, date, kind and sections, and the public records.
2. Call `read_development_evidence` for the words of a section. Copy the IDs from that list, and never guess one:
   `evidence_unavailable` means that no such ID exists, not that the document is missing. Follow `nextOffset`, and say so
   if you stopped early.
3. Quote the exact words, and name the document and the section. If the words and a declared value do not agree, show
   both, and choose none.

## Public permit records

Do this only if `publicRecords` has a table.

- Say who published it and as of when. Give a row as it was published, with its unit if one is declared. A blank or
  `*****` means that the agency gives no value.
- It is about other projects. It moves no date and makes no permit ready here.
- To compare it, set the published dates next to the supplied permit window, both as they are. Do not work out an average or
  a duration. A date of decision before the date of receipt is an error of the table: say so.
- The table does not explain its codes, such as those for a status. Give a code as it stands, and do not guess what it means.
- `complete` is false if you see only the first rows. Say so.

## Finish

If something is missing, say who has to supply what: the operator a report or a document, or the asset owner a decision.
