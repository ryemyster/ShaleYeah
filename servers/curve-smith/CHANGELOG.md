# Changelog — @shaleyeah/server-curve-smith

## [Unreleased]

- #1177, breaking: `read_forecast_inputs`, `calculate_forecast` and `compare_forecasts` return a view for reading (`src/shown-forecasts.ts`). In rehearsals a model gave the average of one well as the total of three, called b = 0 a constant rate, and read an error of 0.027 as 27%. The draft, and so the packet for the review, still holds every value as it was calculated.
  - `stillToCome` holds what each well still produces, and `allWellsTogether` their sum. Nothing had that sum before. It also says when a curve ends before the last measured rate.
  - `sinceFirstMeasurement` holds the average of one well, and says that it is no total and not what is left. Both take the place of `modeled` and `remaining`.
  - `decline` names the decline: exponential, harmonic or hyperbolic.
  - `errors` holds both errors in percent beside their limits, in place of `validation` and `quality`.
  - A comparison adds `differences` (`otherMinusFirst`), and `closestToTheHeldOutRates` in words. Volumes are rounded to whole units, and rates to four digits.
  - The inputs hold the limitations of the operating basis, and no longer only their number. They say that the rates come from monthly volumes, and how to get the results (`howToGetTheirResults`). `reviewStatus` is gone: it was read as "not calculated yet".
  - An ID that nobody declared is refused with `unknown_forecast` and the declared ones, also in `calculate_forecast`. The code `forecast_missing` is gone: after one invented ID, a model told the person that no forecast had been declared. `revision_mismatch` names the declared ones too. A wrong revision of the task is answered with the right one.

- #1197: use the shared parts of the later servers.
  - Its sources are read and checked by the shared `TaskSourceService`, as in Title. A caller needs the scopes `reservoir:read` and `source:read` for every use. A source outside the task is refused with `source_not_supplied`; before, it was `source_binding_mismatch`. A page counts whole characters. IDs and revisions may hold only letters, digits and `_ . : / -`.
  - The review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`. Breaking: a review policy has to name all three `requiredGates`.
  - The packaging and container checks are shared scripts of the repository. `test:extraction`, which ran the same check again, is gone.

- #875: the check that an input is exactly the named source comes from the SDK. Nothing changes for operators.

- #874: the private binding is opened by `openLocalBinding` of the SDK. Nothing changes for operators. The type `ForecastSource` is gone; it was the same as `FetchedSource` of the connectors.

- #1117: the architecture page describes the decline fit, monthly volumes and the import of published production. No behavior changes.

- #872: the settings of the approval policies come from the SDK's shared binding. Nothing changes for operators.

- #868: work can be submitted in any question of a conversation. Before, only the first one worked, and later ones failed with `context_binding_mismatch`.

- #867: the source and review tools come from the SDK. Nothing changes for callers.

- #866: the optional note uses the SDK's `writeReviewerNote`. Nothing changes for callers.

- #865, breaking: the production import uses the shared import code of the SDK. An existing history now stops it with `output_exists`, where it was `history_exists`, and messages start with `Import stopped`.

- #1080, breaking: forecast results list their sources once, in `sourceArtifacts`; the extra `sourceArtifact` is gone. Reading one source still returns `sourceArtifact`. Remove exports that nothing used, fallback values that could never apply, and the `test:coverage` alias.

- #1076: a modeled result says in `quantity` that its rates and volumes are an `average-per-well`, or belong to `one-scenario`.

- #1068, breaking: a fit minimizes the squared error of the daily rates, and the method is `equal-well-mean-fixed-b-rate-regression-v1`. Before, it minimized the error of transformed rates, which failed on real shale wells with b above 0. Forecasts of noisy histories change; b stays a declared assumption. `rates_do_not_decline` and `decline_too_steep` replace `outside_decline_model`. A daily history may hold back more than 601 days.

- #862: an owner's policy may approve `record_forecast`, through the optional `review.autonomy` of the private binding. Without it, a person approves everything. [How to set it up](docs/AUTONOMY.md).

- #859, #860, #861: the review command also has `outcomes`, `autonomy`, `later` and `purge`, and takes a reason as plain text. The context of a review may name the Reservoir Engineer's own earlier forecasts.

- #858: the captured evaluation cases include monthly volumes. No product change.

- #857: a refused or failed employee tool returns its reason as `blocker.code`, for example `authority_denied` or `stale_source`, and says if a retry can help. Before, every refusal looked like a temporary failure. A whole conversation through the Reservoir Engineer's service is tested against this server.

- #856, breaking: the optional note of `generate_type_curve` uses the shared model runtime. Set `CURVE_SMITH_MODEL_CONFIG_FILE` instead of passing `synthesis` or `invokeLLM`. The old `callLLM` path is gone. The note names the model that wrote it, and `invalid_output` is a new reason.

- #855: import monthly production live from published files, with layouts for Colorado (ECMC) and the US Gulf (BSEE). A history can hold monthly volumes with producing days (version `0.2.0`). The operating basis declares how they become rates, and shut-in, partial and unreported months are listed. Production can be up to ten years old if the operator allows it (`maxObservationAgeSeconds`).

- #854, breaking: read every source through the shared connector runtime. The private binding is version 0.2.0: `connectorConfiguration` replaces `sources` and `sourceGrant`, and the rate unit is declared for `wells.observations.rate`. [How to move a binding](docs/EMPLOYEE_INPUTS.md#move-a-010-binding). Refused reads are recorded too, with the source and the reason. Remove `createProductionSnapshotHook`, which no launcher used.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #681: add exact production-history, operating-basis and forecast-assumption JSON sources, current grants, secret exclusion and required audit. Expose bounded source/calculation/draft/review tools with actual fit and holdout diagnostics, explicit units/time/cutoff and unavailable uncertainty.
- #681: require current source/context/action bindings, installed actual-output qualification and exact human approval before idempotent private forecast save. Add protected native provider/restart/revocation controls, independent packages and required non-root container journeys.
- #681: delete old unscoped file-fit/proxy-quality tools and generated modules. Reuse accepted #712 numerical kernels unchanged; synthetic conformance supplies no reserves or field-accuracy claim.

- Replace fixed-tier type curves and fabricated P10/P50/P90 values with versioned
  analog-rate fitting or explicit scenarios. Preserve source/synthetic labels,
  fit diagnostics and unavailable uncertainty. (#712)
- Use one finite Arps volume kernel with declared daily-rate/time units, horizon
  and economic cutoff; cover exponential/harmonic/zero and floating-point limits.
  Delete the wrong cumulative helper, implicit gas/oil conversion and its outer
  file-error tier fallback. Wider file fitting remains assigned to #681.
- Keep optional host-configured model interpretation separate from numerical
  outputs and authority. Replace SDK-only/copied-prompt tests with owning
  numerical, handler and independent stdio controls; use a package-local runner.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/curve-smith.ts`
