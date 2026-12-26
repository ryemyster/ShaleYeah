---
name: instrument-chain-review
description: Go through the supplied instruments, their order and what they say. Use for questions about the chain of title, a missing, conflicting or unread document, the words of an instrument, a published or agency table of owners and its percentages, exceptions, or why an input is blocked.
metadata:
  version: "1.0.0"
---

# Review the instruments and the chain

## Get the evidence

1. Call `read_title_inputs` with the exact task ID and revision. It lists every instrument with its recording, dates,
   declared order and sections, the questions of the examination, and the public records.
2. Call `trace_chain_of_title` for the instruments that count, in their order, and for the `exceptions`.
3. Call `read_title_instrument` for the words of a section. Copy the instrument and section IDs from the list of step 1, and
   never guess one: `instrument_unavailable` means that no such ID exists, not that the document is missing. Follow
   `nextOffset`, and say so if you stopped early.
4. If a call reports a blocker, give its `code` and what it means. The `exceptions.md` reference explains the codes.

## Report

- The instruments in their order: recording ID, date, and from whom to whom. The order and the links are the
  operator's statement.
- Each exception in plain words: which instrument, what is wrong, and what it leaves open. An instrument can be
  in the inventory and still not count. Then it is not in `chain`.
- Required instruments that are missing, from `coverage`.
- For what an instrument says, quote its exact words, and name the instrument and the section. If the words and the
  declared share do not agree, show both, and choose none.

`chainIsComplete` is `unknown`. So the answer is "That is not known", and neither yes nor no. Then say two things: whether the operator's
own list has a gap, from `coverage` and `exceptions`, and that nobody searched the public records for more.

## Public records

Do this only if `publicRecords` has a table.

- Say who published it and as of when. Give a row as it was published, with its unit.
- It is no instrument. It proves no share, closes no gap and adds nothing to the chain.
- To compare it, call `examine_ownership`, and set the published value next to the calculated share of the same person:
  give both as they are, and convert neither. A table often does not say which interest or depth it means: say so. Do
  not call one of them wrong. Why they differ, a landman has to find out.
- `complete` is false if you see only the first rows. Say so.

## Finish

If there is a gap, say who has to supply what: the operator a document, or the title reviewer a decision. If there is
none, stop there. Never fill a gap yourself.
