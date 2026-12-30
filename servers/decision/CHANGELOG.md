# Changelog — @shaleyeah/server-decision

## [Unreleased]

- #1189: the three views say more plainly what a value is. A specialist's review has `preparedBy`, `approvedBy` and `approvedAt`, and `dissentFrom` lists who dissents. The bid has `leavesForPrice`, what each limit leaves for the price, and `limitedBy`, the smallest of them. The portfolio has `beforePercent` and `afterPercent`, rounded to two decimals, beside the exact fractions. The decision has `otherChecks`: before, a price or a concentration outside the limits made the whole assessment "outside" and stood nowhere in this view. The inputs say which tool has which result, and leave out the hashes and names that only the server compares. `missing_observation` names every missing quote at once. The calculation and the packet for the review are unchanged.
  - **For other clients of Decision:** the views no longer repeat seven approvals with `false`, and `investmentApproved: "unknown"`. In their place stands `investmentDecision: "nobody-has-decided"`, because a model read them as "no, we should not buy it". `workReviewStatus` is only in the packet.

- #1092: remove exports that nobody used, the package's own build script, the second run of the package check (`test:extraction`), `test:coverage`, which measured nothing, and the plain JavaScript client test that the installed package check repeats. The package and container checks are the shared ones.

- #982: an owner's policy may approve routine private packets, with limits, a daily maximum, a stop switch and an undo. Off by default. A packet outside the mandate, with a dissent or with an open conflict always waits for a person. See `docs/AUTONOMY.md`.

- #978: each view shows only its own part, and says what its values do not show, such as `marketValue`: unknown, beside the bid ceiling. Before, all three views returned the same result.

- #976: **breaking for other clients of Decision.** `draft_investment_packet` takes `summary` and `observations` with quoted words, and no longer a finished proposal with byte positions and hashes. `prepare_investment_review` and `investment_review_status` are `prepare_review` and `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws. A refused draft names the answer, the question or the document that is meant.

- #975: import published lease bids live, with `node dist/import-public-data.js`: the winning bids for federal offshore leases of BOEM. The table stands beside the documents and changes no value.

- #974: read every source through the shared connector runtime. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `sources` and `sourceGrant`; see `docs/INPUTS.md`. Up to 13 tables of public records can be added. The server's own source reading and the unused snapshot hook are gone. A source outside the task is `source_not_supplied`.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1210: the isolation check runs the employee's tests on its installed wheel, and no longer repeats the server tests in the clean source copy.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #690: Source-bound deterministic specialist/mandate, price/cost/funding and portfolio reconciliation with exact original citations and protected private human review. Retire monolithic model synthesis, source-count confidence, NPV bid multipliers, arbitrary output paths and obsolete heuristic/fake-provider tests. Add independent operator-file/API, generic/external client, native provider, review, wheel/archive and production-only qualification; clean standalone builds.
- Bind the HTTP example's access policy to the Investment tool names; verify complete coverage and read/review/record scopes against the actual public registry without requiring a local listener.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/decision.ts`
