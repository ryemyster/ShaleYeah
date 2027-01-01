---
name: instrument-chain-review
description: Go through the supplied instruments, their order and what they say. Use for questions about the chain of title, who conveyed what to whom, a missing, conflicting or unread document, the words of an instrument, exceptions, or why an input is blocked.
metadata:
  version: "1.1.0"
---

# Review the instruments and the chain

## Get the evidence

1. Call `trace_chain_of_title` for the instruments that count, in their order, who conveyed what to whom, and the exceptions.
2. For the words of an instrument, call `read_title_inputs`: they stand under each section. Only for a long section that it does
   not show, call `read_title_instrument`. Follow `nextOffset`, and say so if you stopped early.
3. If a call reports a blocker, give its `code` and what it means. The `refusals.md` reference explains the codes. A name
   that you got wrong does not mean that a document is missing: take one that the refusal lists, and call again.

## Report

- Whether the chain is complete: give `isItComplete` in its words, with whether a required instrument is missing, and that
  nobody searched the public records for others. Unknown is not "no".
- The instruments in their order: recording, date, and from whom to whom. The order and the links are the operator's
  statement.
- Each exception in its words: which instrument, what is wrong, and what it leaves open.
- For what an instrument says, quote its exact words, and name the instrument and the section. If the words and the
  declared share do not agree, show both, and choose none.

A published table of owners is no instrument. It closes no gap and adds nothing to the chain.

## Finish

If there is a gap, say who has to supply what: the operator a document, or the title reviewer a decision. If there is
none, stop there. Never fill a gap yourself.
