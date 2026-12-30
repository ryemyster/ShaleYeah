# Changelog — @shaleyeah/server-geowiz

## [Unreleased]

- #1176, breaking: a result says in words what nobody measured, and never leaves it empty. In rehearsals a model read `hydrocarbon_indicators: []` as "no gas", and `passesThresholds: null` as "does not meet the standard".
  - A source answers to the operator's own address too (`evidence.uri`), which an employee sees in its record.
  - A name that is no source of the task is refused with `unknown_source` and the IDs that this caller can read. `source_not_supplied` is gone: after one mistyped address, a model told the person in every further answer that the data is missing. A wrong layer is refused with the names of the layers.
  - `assess_quality` returns `threshold` (`{completeness, reached}`, or `nobody-asked-for-one`) in place of `passesThresholds`, `issues`, `metrics`, `overallScore` and `confidence`.
  - `process_well_logs` returns each curve once, in the pages of `curves`. `geologicalInsights` and `qualityMetrics` are gone.
  - `analyze_formation` returns `requestedFormations` with `foundInTheLog: "not-known"` and the depth range of the log. The empty fields such as `netPay` are gone: `unknowns` says what no well log alone establishes, now also the rock type, and gas, oil and water.
  - Every result has `sourceDate` with the date and the age in days. `inputReview` counts the samples (`samplesPresent`, `samplesExpected`) and gives the length of the log.
  - `analyze_formation` and `review_dataset` no longer return `status`. "partial" stood there if only the optional note was missing, and a model repeated the complete measurement.
  - The work for a review names the numbers of the title and the summary that stand in no measurement of the source. In a rehearsal a finding with "85% coverage" was submitted, and the log had 95.2%.
  - `review_dataset` says `not-stated` for a unit or a reference system that the file leaves open.
  - Fixed: the optional note of a model is left out after 20 seconds, as #1197 said and the code did not do. A note with a number that stands in no measurement is left out too (`invented_number`).

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1197: the review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`.
  - Breaking: a review policy has to name all three `requiredGates`. One that leaves a check out is refused with `required_gates`, as in Risk Analysis and Title.
  - The optional note of a model is left out after 20 seconds (`too_slow`), so that the measurements still arrive in time.
  - A source that another tool reads is refused with the name of that tool. The code is still `unsupported_capability`.

- #1166, breaking: one private file, `GEOWIZ_CONFIG_FILE`, holds the task, its sources and the review, opened by the shared `openLocalBinding`.
  - It replaces `GEOWIZ_SOURCE_CONFIG_FILE`, `GEOWIZ_SOURCE_AUDIT_FILE` and `GEOWIZ_REVIEW_CONFIG_FILE`. The launcher's settings name it as `geologyConfigFile`, and the model and credential files are set as `GEOWIZ_MODEL_CONFIG_FILE` and `GEOWIZ_CREDENTIAL_CONFIG_FILE`. `docs/DATA_SOURCES.md` says how to move. Only sources that the task names are read.
  - New: `draft_finding` writes the work for a finding, and `get_context_source_metadata` confirms the rights to a source. The review writes the work again and refuses any other. Packets have version `geowiz-review-0.2.0`; open reviews of 0.1.0 have to be submitted again.
  - A finding holds `assumptions` and `uncertainty` instead of free `metadata`, and the type `document` is gone, because Geowiz reads none.
  - Removed inputs without effect: `outputPath`, `format` of `process_well_logs`, `dataType` and `thresholds.accuracy` of `assess_quality`. The last one failed every log. They are refused now.
  - The tools find a source by its `id`, by its `uri` in the task, or by its configured place. Anything else is `source_not_supplied`; before, it was `access_denied`.
  - A refusal of a review tool names its code under `blocker`, as in the other servers.
  - `examples/review.mjs` signs in to a data room too. Before, it could not read such a source again.
  - Removed: `src/tools/curve-qc.ts` and the command line of the parser, which only their tests used, and four empty folders that every start created.

- #1116: the documents say that Geowiz keeps no HTTP sessions, and what it reads besides well logs. No behavior changes.

- #862: read the approval policy settings with the shared `autonomyConfigSchema` and `createAutonomyOptions`. The configuration is unchanged.

- #860: `examples/review.mjs` uses the shared `runReviewCommand`. A failed command names a safe reason code, and `later` prints one line.

- #856: start with the shared `loadHostModels`. No behavior changes.

- #1039, breaking: `analyze_formation` no longer offers `analysisType`, `formationName`, `formationId` and `matchThreshold`, and `process_well_logs` no longer offers `qualityAssessment`, `wellName`, `wellId` and `matchThreshold`. They had no effect, and a name came back with `matchScore: 1.0` that nobody had compared. The LAS tools now refuse an input that they do not know. The `DASHBOARD_BASE_URL` setting is gone.

- #1034: read LAS 1.2 and wrapped logs. Treat `F`, `FT` and `FEET` as one unit, compare depth steps at the precision of the depth, and keep a log whose header repeats an item. If the two values differ, neither is used and the review warns with `conflicting_header_item`. `review_dataset` also describes DLIS, WITSML 1.4 and SEG-Y.

- #852: add `review_dataset`, which describes approved maps, tables, databases and feeds. Seismic, DLIS, WITSML, documents and ARIES are still `unsupported_capability`. Add [formats and public data](docs/FORMATS.md).

- #1021: an operator can allow well logs of up to 100 years old, in a connector that reads only LAS.

- #831: an owner's policy can approve private findings. Add `autonomy` to the review configuration, and use `review.mjs autonomy` and `review.mjs later`. See `docs/AUTONOMY.md`.

- #826: a draft may list the lessons that shaped it.

- #834: add `review.mjs outcomes NEW_FILE`, a content-free export of every review for scorecards.

- #823: a draft may list earlier findings that the Geologist remembers, and the reviewer sees them. Findings shared by another employee are still refused. The review guide explains how to keep an approved finding for later tasks.

- #823: the container check gives source reads 30 seconds, and names the refusals Geowiz recorded when an employee step fails. One slow disk flush could exceed the previous second and block an approved save. No change to the server.

- #820: a review can be prepared from a conversation that already has earlier turns, or that used a skill. Before, Geowiz refused both. The reviewer sees them listed, and any other unverified record is still refused.

- #1024: publish the synthesis schema for the [model trial kit](../../docs/model-trial/README.md), with a test that it is the one Geowiz sends. No behavior changes.

- #1023: delete four leftover output files from tools that #813 removed. No behavior changes.

- #819: read permitted LAS files over HTTPS, SFTP and S3-compatible object storage, with OAuth2 or stored-key sign-in, selected in connector configuration 0.2.0.

- #817: read sources through the pluggable connector runtime and accept connector configuration 0.2.0. Existing 0.1.0 source files give the same evidence.

- #816: optional synthesis accepts model profile 0.2.0 (Gemini, Gemini on Vertex AI, Claude, OpenAI-compatible) and reports `residency` in its model metadata. Claude on Vertex AI, Bedrock and Azure is refused at startup.

- #815: optional `GEOWIZ_CREDENTIAL_CONFIG_FILE` (stdio) and `credentialConfigFile` (HTTP) resolve model and source keys through the shared credential resolver. Without them, `file:` model keys work as before.

- #984: `noExplicitAny` is an error and cognitive complexity (max 15) is reported; 4 existing over-limit functions recorded in `maintainability-baseline.json`.

- #813: remove the `process_gis`, `process_access_database`, `process_document`, `process_seismic_data` and `process_aries_database` tools and all seven demo processors (GIS, Access, document, seismic, ARIES, WITSML and the multi-format well-log dispatcher with its DLIS demo path). `process_well_logs` accepts `format` `auto`/`las` and `assess_quality` accepts `dataType` `las`; a non-LAS source returns `unsupported_capability`. Drop `@turf/turf`, `shapefile`, `xml2js` and their type packages, the format smoke script and non-LAS sample files. Add `tests/tool-surface.test.ts`.

- #692: accept the SDK's single root migration guide in extraction archives after validating its package identity. Keep foreign documents, nested content, directory substitutions, links, private data and dataset drift rejected; require a passing baseline before fault controls.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #541: reuse the shared durable review, private configuration reader and portable qualification adapter through Geowiz-specific facades. Preserve public packet/action/storage semantics and source authorization; include the employee helper wheel in standalone exports.

- #674: require nonempty Docker server metadata with no reported client/server errors before image qualification. Add tests for successful CLI exits with unavailable server information; isolate the negative test's Docker context.

- #674: generic fixture client refuses remote/ambiguous endpoints before reading private settings and never follows redirects; endpoint comes from the harness argument, not file content. New real redirect/refusal controls run in extraction and required CI.

- #674: extraction proof requires the installed employee's context-write boundary to reject unsupported business-contract versions before accepting the valid task.

- #674: container readiness reads both Docker log streams, including the MCP startup diagnostic on stderr; a regression control preserves stdout-only parsing for structured command results.

- #674: own build/test configuration and local contract/profile fixtures; allowlisted built archive and runtime start, clean source/installed-unit acceptance command, separate Node/Python-verifier image and required actor-separated container journey. Shared helper archives/wheels/locks and metadata receipts preserve exact source/context/qualification/review boundaries; no image-baked secrets or employee access to reviewer settings. Deleted displaced parent test-runner/config dependencies; hosted/live/domain support remains separate.

- #577: mandatory private qualification verifier on human approval and protected continuation, exact packet/work/scope/task/product receipts and expiry, stored receipt hash and fail-closed existing grants. Added bounded installed Python adapter without shell/inherited credentials/model paths, actual CLI/MCP qualification controls and process failure/output/cancellation coverage. Reported eval settings cannot waive this gate.

- #673: update the standalone installed-client interoperability probe to the exact packet/grant save interface, retaining its forbidden-save/anonymous/source-audit assertions. CI exposed its retired six-argument call; the actual new backend/CLI controls remain intact.

- #673: record validated canonical review events in the same decision transaction, preserving zero/absent reported human time and correction counts and computing scoped revision attempts. Optional owned CLI measurement JSON is distinct from authority and professional qualification; fixture provenance is the default. Reject timezone-formatted expired context and source metadata drift without trusting revision bump discipline.

- #673: add immutable bounded review packets, separate enrolled local human CLI/API, versioned policy/source/content checks and exact-grant command enforcement. Private SQLite commits finding, prepared/completed audit and consumed outcome together; exact retries are idempotent. Add expiry cleanup, capacity/ownership/revision gates and real generic-MCP/human-CLI controls. Remove unguarded timestamp/confidence JSON save and obsolete vector-promotion comments. Node >=22.13 with built-in SQLite is required; remote reviewer/IAM and full extraction remain separate qualification.

- #671: result contract 0.2.0 now returns a versioned input-review packet: exact source hash, observed/null counts, sample statistics, explicit density assumptions, nullable conclusions and review revision. Strict LAS 2 depth/null/unit checks and typed permanent diagnostics replace skipped/malformed rows and invented geology. Optional cited model notes remain unreviewed; outages preserve deterministic evidence. Removed named formation/depth/default-pay/TOC/permeability guesses and synthetic fitted QC; independent public samples and real CLI/MCP controls gate reference coverage.

- #574: the protected local launcher's fixture gets a separate ten-second cold-start budget within a twenty-second test deadline. CI exceeded its old five-second startup limit under parallel workspace load; access/secret assertions and runtime request/audit policy are preserved.

- #574: forwards trusted event bindings and loads optional private eventConfigFile in the HTTP launcher. Actual native two-provider tests join client/backend event IDs and verified source hashes. Access/source audit remains separate; reference MCP operational stdout/raw exception logging is displaced by shared SDK behavior.


- #667: split shared-file and symlink credential-refusal launcher controls into independent cases, preserving each ten-second startup deadline and every exit/redaction/no-listener assertion. This prevents a combined cold-start fixture budget from canceling successful security controls under workspace CI load; runtime access policy is unchanged.

- #670: routed file-based MCP calls through installed source adapters, server-owned current grants, durable audit and private exact-byte snapshots. Emit canonical sourceArtifact provenance; remove displaced MCP outputPath writes/ad hoc file metadata. Add source fetch/health, private bootstrap, revocation and actual protected-consumer controls. Non-LAS handlers now explicitly decline unsupported formats; domain helper repairs remain #671.

### Changed
- #669: explicit Gemini/Anthropic profiles across Geologist reasoning and Geowiz formation synthesis, private credentials, capability/limit checks, provider receipts and independent judge configuration. Remove reference vendor defaults and fabricated synthesis fallback; offline native ADK/MCP conformance preserves role tools and save confirmation.

### Documentation

- #679: linked the installed credential-aware Python employee client and actual protected-Geowiz controls. Transport success does not qualify fixed quality metrics, source rights or backend review.

### Added

- **Configured HTTP access reference** (#678) — added the private credential/policy/audit local launcher, restricted sample read scopes and real external-client backend checks. Factory injection uses the shared SDK ingress boundary; removed anonymous HTTP and retired TypeScript employee connection instructions. Actual data-quality metrics, source rights, protected review and live employee/issuer/TLS qualification remain with their owners.

### Changed

- **Deployment documentation** (#578) — replaced unbuilt Docker/Compose/Kong production examples with current workspace build/start/health commands, actual config/storage and planned extraction/identity/state gates. Corrected the retired employee command, health server version and stateless/256MB/unsupported environment claims. No tool runtime change.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/geowiz.ts`
