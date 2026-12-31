# Changelog — @shaleyeah/server-econobot

## [Unreleased]

- #1178, breaking: `read_scenario_inputs`, `calculate_scenario` and `compare_scenarios` return a view for reading (`src/shown-scenarios.ts`). In rehearsals a model answered "yes, it earns its money back" for a scenario with a negative NPV, made up an IRR where none exists, and lost a digit while it copied an amount. The draft, and so the packet for the review, still holds every value as it was calculated.
  - NPV, IRR and payback are words with their currency and period, in place of `economics`. The payback says too whether the money is back with discounting. An IRR or a payback that does not exist gives its reason in words, and not only a code.
  - The declared price stands beside each scenario (`src/prices.ts`). Before, it was only in the text of the price deck, and an answer gave 60 dollars for a scenario that was declared with 55.
  - The inputs and the comparison hold the latest published price of each series and its range (`publishedPrices`), if the task has a table that `eia-prices` imported. Before, the employee had to find that file first and read it.
  - `npvFromHighToLow` holds the order. Each scenario says how far it is from the others (`comparedWithOthers`), also in percent of the other NPV if that one is above zero. Both take the place of `npvDifferences`, which had only the differences to the first scenario.
  - The inputs say what each source is used for, and what nobody checked. `reviewStatus` and `authorizesInvestment` are gone from these results.
  - Each result says that it holds for the declared scenarios only (`holdsFor`).
  - `compare_scenarios` without `scenarioIds` compares every declared scenario.
  - A name that nobody declared is refused with `wrong_scenario_name` and the declared ones. Before, it was `scenario_input_missing`, and a model told the person that no scenario had been declared. A wrong revision, a wrong source and scenarios that cannot be compared say what exists or differs.

- #905: the reader of EIA's answers is now the shared `collectEiaSeries`. Nothing changes for an operator.

- #1197: use the shared parts of the later servers.
  - Its sources are read and checked by the shared `TaskSourceService`, as in Title. A caller needs the scopes `economics:read` and `source:read` for every use. Every answer, and not only a draft, is now checked for secrets, and the rights and the age of its sources are checked again before it leaves. A source outside the task is refused with `source_not_supplied`; before, it was `source_binding_mismatch`. A page counts whole characters. IDs and revisions may hold only letters, digits and `_ . : / -`.
  - The review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`. Breaking: a review policy has to name all three `requiredGates`.
  - The packaging and container checks are shared scripts of the repository. `test:extraction`, which ran the same check again, is gone.
  - The optional note of a model is left out after 20 seconds (`too_slow`).

- #875: the import of a published CSV table comes from the SDK. Nothing changes for operators.

- #874: the private binding is opened by `openLocalBinding` of the SDK. Nothing changes for operators.

- #1118: the architecture page describes the import of published data. No behavior changes.

- #1081, breaking: scenario results list their sources once, in `sourceArtifacts`; the extra `sourceArtifact` is gone. Reading one source still returns `sourceArtifact`. Remove exports that nothing used.

- #872: an owner's policy may approve `record_scenario`, through the optional `review.autonomy` of the private binding. Without it, a person approves everything. [How to set it up](docs/AUTONOMY.md).

- #869: a review may name the employee's own remembered findings; those of another employee are refused. `examples/review.mjs` is the SDK's shared review command, with `outcomes` and plain-text reasons.

- #868: `compare_scenarios` returns `npvDifferences`, the NPV of each scenario minus that of the first one.

- #868: the check that a review holds exactly the drafted work comes from the SDK. Nothing changes for callers.

- #867: a refused employee tool answers with the safe code in `blocker` and an `error_type`, where it only failed before.

- #866, breaking: the optional note of `analyze_economics` runs on the model that the host configures in `ECONOBOT_MODEL_CONFIG_FILE`, from any supported provider. The options `synthesis` and `invokeLLM` are gone. The model no longer gets the names of sources, and a model of another employee is refused.

- #865: add `import-public-data`. It fetches EIA spot prices, or chosen rows of a published CSV table, live through the connector runtime and writes one private table for a scenario to cite. [How to use it](docs/PUBLIC_DATA.md).

- #864: delete the EIA snapshot transport, which no launcher used. Every source is read through the shared connector runtime, and tests at the launcher's level show that a changed, old, unpermitted or misplaced file is refused.

- #854: record source reads with the shared `sourceAccessEvents`. Started and refused reads now name the source, and a refused one says why.

- #817: read sources through the pluggable connector runtime. The optional EIA snapshot hook is now a transport, `createEiaSnapshotTransport` (previously `createEiaSnapshotAdapter`), and passes the shared conformance checks.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #680: separate initial native execution from pending-review restart verification, and run Python-heavy integration files serially in source and installed-archive checks. Preserve each subprocess deadline and every source, qualification and human-review assertion.

- #680: add all-source-backed operator scenarios, bounded evidence queries, current source rights and secret/audit checks, separate enrolled human inspection/decisions and installed exact qualification before private storage. Preserve #711 mathematics. Add independent source/archive and separate employee/tool container qualification with pinned production dependencies. Optional EIA snapshot mapping remains offline and host supplied.

- #711: one explicit versioned currency/period/source-linked cash-flow contract for all tools; residual-verified bounded IRR, honest no-solution/ambiguity/convergence/range states, literal zeros and period-end payback. Test published NPV/IRR examples and actual generic MCP responses without paid keys.
- Accumulate payback in the supplied money units with compensation, preserving exact integer recovery instead of introducing normalization rounding; overflow remains explicitly unavailable.
- Preserve host-configured shared `callLLM` only as separate unreviewed interpretation; provider failure cannot change numbers or authorize investment. Default CLI uses no model.
- Remove guessed prices/costs/production/investment/decline, increment-search and clipped IRR, fabricated fallback/confidence/breakeven, inferred Excel/CSV and synthetic price sensitivity. Remove the unused Excel dependency and old prompt-only anti-stub tests. Legacy tool input/output shapes are replaced; Economist adoption remains #680.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/econobot.ts`
