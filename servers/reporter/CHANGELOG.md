# Changelog — @shaleyeah/server-reporter

## [Unreleased]

- #1188: `read_report_inputs` lists what each work states, with value, unit and basis (`stated`, up to 40 findings). `read_reviewed_work` does the same for the other works (`otherWorks`), because a value is often looked for in the wrong one. `check_report_sources` says that it lists only what is open, and where the values stand (`openPointsMeaning`). A refusal names all wrong highlights at once with every finding that there is, and says "write `finding.irr`" to somebody who wrote `irr`, and a refused number the nearest value of a source. A rounded number is still refused. **For other clients of the Reporter:** a highlight of an unknown source is `source_not_supplied`, and no longer `unknown_highlight`. `sourcesAgree: "unknown"` is `agreement: "nobody-compared-them"`, because a model read "unknown" as "no" and reported a conflict that nobody had found.

- #1187: a number of the summary may have a thousands separator that the source does not have: `9,850` is `9850`. Any other difference is still refused.

- #1091: **removed for other clients of the Reporter:** `synthesize_report`, which asked a second model for a note, `get_model_profile`, and `get_reporter_status`, which returned a fixed text. Also gone are the package's own build and container scripts, its archive controls and its separate CI job. The package and container checks are the shared ones.

- #972: an owner's policy may approve routine private reports, with a daily maximum, a stop switch and an undo. Off by default. A report with an unknown value, or with work that only a policy approved, always waits for a person. See `docs/AUTONOMY.md`.

- #968: `read_report_inputs`, `read_reviewed_work` and `check_report_sources` show the sources before anything is written: who approved each work, what is unknown, what conflicts and which evidence is old. The answer never says that the sources agree.

- #966: **breaking for other clients of the Reporter.** `draft_report` takes the `taskRef`, a `summary` and `highlights`, and no requirements and no source IDs. The server writes every value, unit, assumption, open point and disclosure from the sources. A number in the summary that stands in no source is refused. A digit of a hash or of a date does not count as a source, and a lost minus sign makes another number. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws.

- #965: use work that the reviewer of another employee shares with the new `share` command, tested with a forecast from real Colorado volumes. Evidence that is older than the owner allows keeps a report from being submitted.

- #964: read every source through the shared connector runtime, also the requirements. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` and `requirementsSourceRef`; the receipts, grants and metadata grants of version 0.1.0 are gone. The scopes are `reporter:read`, `reporter:review`, `reporter:release` and `source:read`. See `docs/INPUTS.md`. A report that was kept before cannot be read by this version.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1116: the integration guide no longer names an old SDK version.

- #816: the content guard accepts a shared SDK model profile without a credential (a model server on the same machine). Checks for configured keys are unchanged.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #692: accept the SDK's single root migration guide in extraction archives after validating its package identity. Keep foreign documents, nested content, directory substitutions, links, private data, authoring paths and dataset drift rejected; require a passing baseline before fault controls.

- #722: keep the independently executed MCP fixture client in exported production dependencies and verify its import after development packages are removed, before separate container qualification.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #541: assemble reports from current authenticated reviewed work, preserve literal values/units/unknowns and reject conflicting or stale authority. Add private operator configuration, exact qualified human review and bounded release/replay. Delete fabricated confidence, recommendations, default synthesis and arbitrary caller paths.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/reporter.ts`
