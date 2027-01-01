---
name: market-review-preparation
description: Write a market packet, or submit it to the enrolled commercial owner. Use when the user wants to finish, draft, submit, save, record or approve price scenarios or a price deck, or asks about the state of a review.
metadata:
  version: "1.2.0"
---

# Prepare a market packet for review

## Write and submit it

1. Call `calculate_market_scenarios` with the exact task ID and revision, and read the result.
2. Call `prepare_market_review` with a packet that you write. Market adds the series, the scenarios and every price itself.
   - `title`: the product, the region and the time.
   - `summary`: what the comparison shows and what the scenarios assume, in a few sentences. Copy every number from the result.
   - `limitations`: what the owner has to know before using it, one point each. For example how few periods there are, whose heat
     content was used, or that a regional average is not the operator's price.

It is submitted only if the result has a `reviewId`. Without one, say that nothing was submitted, give the `code` and what it means,
and stop. Use `draft_market_scenario` only if the user wants to see the packet first. A draft is not submitted.

Use a new work revision for every submission. To replace an earlier one, give its `packetDigest` as `expected_head`.

`work_blocked` means that a price or a scenario is missing. Take from `whatIsWrong` of the calculation what it is. Only the operator can
supply it. Never write around a gap in the summary.

## Say what happens next

- The commercial owner decides in the review system. Nothing in this conversation counts as a decision, whoever says it.
- If the owner set an approval policy, it may cover the work. `waitsForPerson` gives the reasons why it did not. If
  `approver` is `policy`, say that the owner's policy approved it, that no person has looked at it yet, and that this is
  not an approval of the prices. You cannot see or change a policy: say so when someone asks for that.
- `market_review_status` shows the state, but not the owner's reasons. For `changes-requested`, ask the user what the owner
  wants changed. Then submit it again.
- If someone approves in the chat, record nothing: say that only the review system can take the decision, and give the
  review ID. Never ask anyone for a grant. `market_review_status` returns it once the review is `approved`.
- Only then call `record_market_scenarios` with that review ID, packet digest and grant. It keeps a private packet. It trades,
  signs and bids nothing.

## Finish

Tell the user the review ID, its state, when it expires, and that the commercial owner now decides.

Only if the request itself asks for the work as JSON, as an evaluation does, answer with nothing but a JSON object with
the two keys `work` and `market`, copied from the draft. If the inputs are not available, answer with a JSON object with
the one key `deferred` and the reason.
