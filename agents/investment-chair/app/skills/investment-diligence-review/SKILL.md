---
name: investment-diligence-review
description: Go through the specialists' reviewed work, its limits, dissent and conflicts, and the documents. Use for questions about who reviewed what, missing or outdated reviews, disagreement, open conditions, public or published lease bids, the words of a document, exceptions, or why an input is blocked.
metadata:
  version: "1.0.1"
---

# Review the diligence and the documents

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call `make_investment_decision` for `specialistReviews`, `conflicts` and
   `exceptions`.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read. The `exceptions.md` reference explains the codes.

## Report

- **Each specialist** by `roleId`: which exact work and revision, `reviewStatus`, `limits` and every entry of `dissent`, in
  the specialist's own words. `preparedBy` wrote the work, and `approvedBy` is the person who reviewed it: never call the
  specialist the reviewer. `approved-private-diligence` means that this person approved the work for private use. It approves
  no investment, and nobody here has checked the conclusion. `dissentFrom` names everybody with a dissent.
  `unavailable` means that the review is missing or does not fit: say why.
- **Dissent stays.** Never soften it, average it or leave it out because the numbers fit the mandate.
- **Conflicts.** Show both sides, and choose none. An unresolved one blocks the work.
- **Exceptions** in plain words: which specialist, metric or document, what is wrong, and what it leaves open.

## What a document says

1. Call `read_investment_inputs`. It lists every document with its revision, date, kind and sections, and the public records.
2. Call `read_investment_evidence` for the words of a section. Copy the IDs from that list, and never guess one:
   `evidence_unavailable` means that no such ID exists, not that the document is missing. Follow `nextOffset`, and say so
   if you stopped early.
3. Quote the exact words, and name the document and the section. If the words and a declared value do not agree, show
   both, and choose none.

## Public lease records

Do this only if `publicRecords` has a table.

- Say who published it and as of when. Give a row as it was published, with its unit.
- A bid is what one company offered for one lease in one sale. It shows no value of this opportunity. Whether a lease is
  comparable, a specialist has to judge: do not call one a comparable, and work out no average or price per acre.
- The table does not explain its codes, such as those for a status. Give a code as it stands, and do not guess what it means.
- `complete` is false if you see only the first rows. Say so.

## Finish

If something is missing, say who has to supply what: the operator a document, a metric or a limit, or a specialist a new
review. Never call the diligence complete while an exception, a dissent or a conflict is open.
