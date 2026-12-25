---
name: ownership-review
description: Explain who holds what share of a tract, by kind of interest and depth, and the term of a lease. Use for questions about ownership, record title, operating rights, working interest, net revenue interest, royalties, burdens, a share that somebody else published, or whether a lease still runs. Not for a percentage from a published table.
metadata:
  version: "1.0.0"
---

# Review the ownership

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `examine_ownership` for any question about a share, also a share that somebody else published.
   - `check_burdens` for royalties and overriding royalties, and what each is a share of.
   - `analyze_lease` for whether a lease still runs: the end of its primary term, and what the operator reports about
     holding.

   Each result names the holders in `parties` and gives the depths in `depthBands`.
2. For a share that somebody else published, also call `read_title_inputs`: `publicRecords` has the rows. Give the
   published value and the calculated share of the same person side by side, each as it is, and say that a
   published table proves no share. Do not call one of them wrong.
3. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says
   `retryable`, and do not describe what you could not read.

## Report

- One line for each holder: name, kind of interest, depth band and `share`, as the exact fraction that was returned.
  Give the depth of a band once, with its unit. Do not turn a fraction into a percentage or an acreage.
- Record title and operating rights are two interests. A transfer of one leaves the other where it was. Say which
  one you mean every time, and never add them.
- A share belongs to one depth band. Never carry it over to another band, and never add bands.
- `netRevenue` has the working interest, the burdens and what is left. It exists only for the holders and bands that the
  operator asked for. For another holder, say that it was not requested. The `terms.md` reference explains the words.
- Always give the date of the examination, `asOfDate`.

## When `exceptions` is not empty

Give the exceptions before the shares. An instrument with an exception may not be counted, so the shares can still
change: say so. Name the instrument, the party and the band that the exception names. The skill
`instrument-chain-review` explains each code.

## A question with another share

If someone asks "what if the royalty were 1/5", say that no tool calculates it: the operator has to supply an
instrument that says so. Do not work it out.

## Finish

Say that the shares follow from the opening shares and instruments that the operator supplied, and that nobody has
searched the public records or checked that they are valid. Never say that someone owns something "clearly", or that
the title is good.
