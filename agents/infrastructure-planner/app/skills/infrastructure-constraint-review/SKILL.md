---
name: infrastructure-constraint-review
description: Go through map coverage, permits, rights of way, conflicts and the documents. Use for questions about the route, the site, map layers and coordinate systems, permits and requirements, published or agency lists of pipelines, the words of a document, exceptions, or why an input is blocked.
metadata:
  version: "1.0.0"
---

# Review constraints and documents

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `plan_pipeline` for `geography`: the site, and the map layers that cover it.
   - `assess_compliance` for the requirements, `conflicts` and `exceptions`.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.
   The `exceptions.md` reference explains the codes.

## Report

- **Map layers.** `declared-covered` means that the layer has the same coordinate system as the site and that its extent,
  as declared, includes it. It is no survey. It does not show where a pipe runs or that the ground is free. Name each
  layer that is missing or partial.
- **Requirements.** Give the kind and the state that the source reports. `review-required` is open. `supplied-condition` is
  a condition that a source states. Neither says that a permit was granted. Which law or agency applies, a lawyer has to say.
- **Conflicts.** Show both sides, and choose none.
- **Exceptions** in plain words: which option, layer or document, what is wrong, and what it leaves open.

## What a document says

1. Call `read_infrastructure_inputs`. It lists every document with its revision, date, kind and sections, and the public records.
2. Call `read_infrastructure_evidence` for the words of a section. Copy the IDs from that list, and never guess one:
   `evidence_unavailable` means that no such ID exists, not that the document is missing. Follow `nextOffset`, and say so
   if you stopped early.
3. Quote the exact words, and name the document and the section. If the words and a declared value do not agree, show
   both, and choose none.

## Public pipeline records

Do this only if `publicRecords` has a table.

- Say who published it and as of when. Give a row as it was published, with its unit if one is declared. A blank or
  `*****` means that the agency gives no value.
- It shows what exists or existed. It shows no free capacity, no access, no right of way and no price, and it is no map
  layer of this plan.
- Give status, size, product and length as they were published. Whether a pipeline can be used, its owner has to say.
- The table does not explain its codes, such as those for a status. Give a code as it stands, and do not guess what it means.
- `complete` is false if you see only the first rows. Say so.

## Finish

If something is missing, say who has to supply what: the operator a layer, a quote or a document, or the planning owner a
decision. Never call a route clear.
