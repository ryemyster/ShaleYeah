---
name: ownership-review
description: Explain who holds what share of a tract, by kind of interest and depth, and the term of a lease. Use for questions about ownership, record title, operating rights, who may drill, working interest, net revenue interest, royalties, burdens, a share or percentage that somebody else published, or whether a lease still runs.
metadata:
  version: "1.1.0"
---

# Review the ownership

## Get the evidence

Call the tool before you answer, also if an earlier answer in this conversation seems to have the value.

- `examine_ownership` for any question about a share, who may drill, or a share that somebody else published.
- `check_burdens` for royalties and overriding royalties, and what each is a part of.
- `analyze_lease` for whether a lease still runs.

If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`, and do
not describe what you could not read.

## Report

- One line for each holder: name, kind of interest, depth and share, as the exact fraction that was returned. Do not turn a
  fraction into a percentage or an acreage.
- Record title and operating rights are two interests. A transfer of one leaves the other where it was. Say which one you
  mean every time, and never add them.
- A share belongs to one depth. "Below" a depth means deeper, so take the line that starts there. Never carry a share over to
  another depth, and never add depths.
- `netRevenue` says what is left after all burdens, and whose it is. For a holder or depth that is not there, say that the
  operator did not ask for it.
- A royalty can be a part of the working interest or of the whole. Say which one, as the result does.
- Always give the date of the examination, `asOf`.

## A share that somebody else published

Give the row in `published` and the calculated share of the same person side by side, each as it is, and say that a published
table proves no share. Do not call one of them wrong, and convert neither. Why they differ, a landman has to find out.

## Whether a lease still runs

Give `doesItStillRun` in its words, with the date on which the primary term ends. Then say what the operator reports in
`holding`.
Do not say that the lease is valid, active or in force.

## When `exceptions` is not "none"

Give the exceptions before the shares, in their words: the shares can still change.

## A question with another share

Call `check_burdens`, and give `forAnotherRoyalty` in its words: the operator has to supply an instrument that says so. Do not work
it out, and give no number.

## Finish

Say that the shares follow from the opening shares and instruments that the operator supplied, and that nobody has
searched the public records or checked that they are valid. Never say that someone owns something "clearly", or that
the title is good.
