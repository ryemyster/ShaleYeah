# Changelog — @shaleyeah/server-risk-analysis

## [Unreleased]

- #1179, breaking: `read_risk_inputs` and `compare_risk_scenarios` return a view for reading (`src/shown-risks.ts`). In rehearsals a model said that nobody owns a risk, took the difference to another model for the distance to a limit, and called higher losses a higher chance. The draft, and so the packet for the review, still holds every value as it was calculated.
  - Each risk has its statement, consequence, reason for the severity, mitigation and owner. Before, they were only in the text of the register. The most severe risk comes first.
  - Each limit stands beside its value, under `exceeded` or `kept`, in place of `coverage` and `exceeded` with codes.
  - The largest declared loss is there, with the risks that cause it. Nothing had it before.
  - `together` says in words how often two risks happen together, and how often no risk, one or two of them happen at once. A correlation alone was read as "they usually happen together".
  - `comparedWithOthers` says what separates two models: the outcomes, their weights and the losses. It takes the place of `minusFirstModel`. Both sides give the same percentage, because "33.3% lower" here and "50% higher" there were mixed up.
  - `whatCanBeDone` names the open mitigations and who has to deal with them. A model proposed other weights, so that a limit is kept.
  - Tables of past events have their first and last day, and say that they are no chance and no forecast.
  - `calculate_risk` is gone. `compare_risk_scenarios` calculates one model, several, or all if `modelIds` is left out. A model called the tool for a single one with an invented name, and stopped at the refusal.
  - A name that nobody declared is refused with `wrong_model_name` and the declared ones, in place of `model_unavailable`. A model asked the person for the names. A wrong revision and a wrong source say what exists.
  - `reviewStatus` and `riskAccepted` are gone from these results.

- #1197: use the shared parts of the later servers.
  - Its sources are read and checked by the shared `TaskSourceService`, as in Title. A source outside the task is refused with `source_not_supplied`; before, it was `source_binding_mismatch`. A page counts whole characters. IDs and revisions may hold only letters, digits and `_ . : / -`.
  - The review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`. No setting changes.
  - The packaging and container checks are shared scripts of the repository. `test:extraction`, which ran the same check again, is gone.

- #1119: the documents and `.env.example` name the import settings, past events and policies.

- #1082, breaking: risk results list their sources once, in `sourceArtifacts`; the extra `sourceArtifact` is gone. Reading one source still returns `sourceArtifact`. Remove exports that nothing used and the `test:coverage` alias.

- #882: an owner's policy may approve `record_risk_assessment`, through the optional `review.autonomy` of the private binding. Without it, a person approves everything. [How to set it up](docs/AUTONOMY.md).

- #879: a review may name the employee's own remembered findings; those of another employee are refused. `examples/review.mjs` is the SDK's shared review command, with `outcomes` and plain-text reasons.

- #878: `compare_risk_scenarios` returns `comparison`, with the key figures of each model, the limits that it exceeds and its difference to the first one. `read_risk_inputs` separates evidence that can be read (`suppliedEvidence`) from evidence that the operator only names, and reading the latter is refused with `source_not_supplied`. Work can be submitted in any question of a conversation; before, only the first one worked.

- #876, breaking: `prepare_risk_review` is now `prepare_review` and `risk_review_status` is `get_review_status`, as in the other servers. `calculate_risk` and `draft_risk` take `modelId`, and `compare_risk_scenarios` takes `modelIds`: the task already binds the file that defines the models. A refused tool returns `success: false` with a `blocker` instead of failing.

- #875: `import-public-data` fetches a published CSV table live, with a ready example for USGS earthquakes. [How to use it](docs/PUBLIC_DATA.md). A task may have up to 13 tables or documents of evidence next to the three required files. `read_risk_inputs` returns `observedEvidence` and the `evidenceRefs` of each risk. A risk that names another revision than the supplied one stops the work.

- #874, breaking: read every source through the shared connector runtime. The private binding is version 0.2.0: `connectorConfiguration` replaces `sources` and `sourceGrant`, and the unit of the scenarios is declared for `models.states.residualLoss`. [How to name the files](docs/INPUTS.md#name-the-three-files). Delete the snapshot hook `createRiskSnapshotHook`, which no launcher used.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #682: Replace unqualified category scores, fixed correlations, financial proxies and unseeded sampling with exact declared joint-state loss appraisal. Bind three operator JSON exports, explicit policy/coverage, current source rights and canonical unreviewed work; require installed qualification and exact enrolled human approval before one private record. Remove caller-selected writes and SDK-auth-as-job tests. Add generic/external MCP, source/archive/wheel and separate container controls, plus package-local TypeScript configuration.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/risk-analysis.ts`
