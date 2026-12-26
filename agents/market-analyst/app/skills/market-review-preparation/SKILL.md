---
name: market-review-preparation
description: Write a market packet, or submit it to the enrolled commercial owner. Use when the user wants to finish, draft, submit, save, record or approve price scenarios or a price deck, or asks about the state of a review.
metadata:
  version: "1.1.0"
---

# Prepare a market packet for review

## Write it

1. Call `calculate_market_scenarios` with the exact task ID and revision, and read the result.
2. Write three things. Market adds the series, the scenarios and every price itself.
   - `title`: the product, the region and the time.
   - `summary`: what the comparison shows and what the scenarios assume, in a few sentences. Copy every number from the
     result. It has mean differences, but no average price: write none.
   - `limitations`: what the owner has to know before using it, one point each. For example how few periods there are, whose
     heat content was used, or that a regional average is not the operator's price.
3. Call `draft_market_scenario` if the user wants to see it first.

## Submit

Call `prepare_market_review` with the same packet and a new work revision. To replace an earlier submission, use a new work
revision and give that one's `packetDigest` as `expected_head`. It is submitted only if the result has a `reviewId`.
Without one, say that nothing was submitted, give the `code` and what it means, and stop.

`work_blocked` means that a price or a scenario is missing. Call `draft_market_scenario`, and take from `market.blockers`
what it is. Only the operator can supply it. Never write around a gap in the summary.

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
