# Legacy migration ledger

This is the caller-backed keep, refactor and deletion plan for
[Issue #576](https://github.com/ryemyster/ShaleYeah/issues/576). It records the
tracked repository at develop `c1e3085d3d8830c6c2dfb4703960a3a1b38565a3`, inspected
on 2026-10-08. Recheck callers at each replacement PR; this snapshot is not
permission to remove a path still in use. This inventory PR changes documents,
not employee execution or tool algorithms.

Keep the monorepo and independently useful tools. Replace execution duplication
in the owning employee PR, then remove shared runtime code after its last
supported consumer migrates. Starting a blank repository would also discard
contracts, domain fixtures, tool boundaries and useful regression evidence.

ADK (Google's Agent Development Kit) is the primary Python employee framework.
MCP (Model Context Protocol) connects an employee to a separately runnable tool
server. Neither owns the durable business records in [contracts/](../contracts/README.md).
This issue uses **shared contract/process only** operating mode; it does not
change any role's primary mode or delegate professional decisions to a model.

## Decisions and expiry rules

| Decision | Meaning | Required evidence before delivery |
| --- | --- | --- |
| Keep | Independently useful business contract, tool or verified utility | Named callers, declared dependencies, package checks and honest support limits |
| Refactor | Useful behavior with a defective or coupled implementation | Failing behavior cases first; retain the useful behavior at its proper boundary |
| Adapter | Current compatibility path awaiting a named replacement | Direct caller, owning issue and expiry condition; no permanent second runtime |
| Delete after gate | Displaced path to remove in its replacement PR | Last supported caller migrated, replacement accepted, exports/tests/docs/commands removed together |

Numerical and parsing code below is a **retention candidate**, not certified
professional logic. Keep a calculation or format capability only within the
correctness/format envelope its tests and expert review establish. A shape test,
variable output or successful import does not establish that envelope. Defer
unsupported output instead of converting missing input into a plausible result.

Before implementation, the evidence checklist covered tracked paths; production,
test and public-export callers; workspace/CI (continuous integration) commands;
four legacy employees; ten Python wrappers; parser/calculation limits; source and
confidence fallbacks; cleanup guards; deletion owners and extraction gates.
Local file/import verification supplies the conclusions below. Context Engine
investigations returned partial evidence, including a narrower retry; failed
searches were not treated as proof of no consumers.

## Original TypeScript employees and remaining adapters

At the original inventory, each `src/agent/index.ts` contained role configuration,
tool mappings, prompts and a copied task loop. Those files totaled **2,505 lines**: 656 Economist, 655 Reservoir
Engineer, 625 Reporter and 569 Quality Assurance. That is the size of the files,
not a claim that every line is duplicated or should disappear.

| Current path | Direct consumers/evidence | Decision and replacement owner |
| --- | --- | --- |
| Economist copied TypeScript loop, private client, package entry/configuration and TypeScript-only tests | Deleted in #680; [native Economist](../agents/economist/app/agent.py) consumes installed runtime/client/evaluation helpers. Its adapter-only SDK matrix entries were removed. | Replaced by own source-bound context, actual returned-output grading and executing human scenario review; qualified #711 cash-flow logic remains in Econobot |
| Reservoir Engineer copied TypeScript loop, private client, package entry/configuration, generated output and TypeScript-only tests | Deleted in [#681](https://github.com/ryemyster/ShaleYeah/issues/681); [native role](../agents/reservoir-engineer/app/agent.py) uses installed helpers. The last two private-caller SDK test matrices are removed; installed client boundary regressions remain. | Source-bound history/basis/assumptions, actual-output grading, own context and exact qualified human review replace the employee. Accepted #712 kernels remain unchanged. |
| Reporter custom TypeScript loop and private MCP wrapper | Deleted in #541; [ADK role factory](../agents/reporter-agent/app/agent.py) uses installable helpers | Source-faithful report assembly and executing-backend human publication review replace the displaced runtime |
| QA copied TypeScript loop and private client | Deleted in #542; [native QA role](../agents/quality-assurance/app/agent.py) uses installable context/provider/review helpers | Source-bound observed reports, configured performance grading and exact owner dispositions replace the displaced employee surface; retained data-rule algorithms remain in qa-server |

For **each of these four packages**, its owning PR must remove or replace
`src/index.ts`, `src/agent/`, `package.json`, `tsconfig.json`, `biome.json`, the
two TypeScript tests and pnpm/tsx/start/build references in its README and docs.
Remove generated `dist/` from delivered artifacts, obsolete prompts and obsolete
fixtures; retain useful role requirements as ADK assets and meaningful tests.
The package's own `README.md`, `CHANGELOG.md` and `docs/` must describe its new
install/run/check/review lifecycle. Do not delete the matching TypeScript MCP.
Update workspace lock entries as dependencies actually disappear.

#722 mechanically moves the three remaining private TypeScript clients to the
explicit modern protocol; their copied employee loops and deletion owners stay
with #680 and #681. The protocol upgrade does not qualify those employee
implementations. It also removes the nine ADK callers' copied ClientSession,
initialization and serializer implementations in favor of the installed shared
client. Their tool names/argument maps and role brains are retained; own employee
workflows still belong to #682–#690. The old shared HTTP session registry is deleted and replaced
by bounded per-request SDK serving, with transferred lifecycle/trust controls.
The Google model SDK still declares its own optional historical MCP peer; no
such SDK object crosses our selected tool boundary.

The private TypeScript clients use MCP `Client` and Streamable HTTP, return
content blocks, resolve dedicated private credentials, bound discovery and response
bytes, and abort on a bounded deadline. #722 tests real failed tool replies,
redirect refusal and no post-dispatch replay. Full employee qualification remains
separate. Replace with
the installable Python client from [#679](https://github.com/ryemyster/ShaleYeah/issues/679)
and keep typed role tool mappings; remove displaced transport tests with the
client, carrying useful failure/cancellation cases into replacement tests.

## Python MCP adapters

All ten paths below are imported by their package's `app/agent.py`. Geologist
now uses the installed [Python client](../sdk/python/README.md); its thin adapter
keeps only role configuration, labels and nine tool mappings. Its copied protocol
and schema/result logic and old transport-text assertions were replaced in #679.
In #722 the other nine packages adopt the same installable stateless helper,
remove copied initialization/serialization and add private credential-file
configuration. Shared protocol/error/auth/cancel handling belongs in that helper.
Role URL configuration, tool names, typed inputs and human-confirmation mapping
remain role-local. Consolidation does not erase those responsibilities.

| Current adapter path | Replacement/deletion owner | Expiry |
| --- | --- | --- |
| [geologist/app/geowiz_mcp.py](../agents/geologist/app/geowiz_mcp.py) | #679 replaced protocol plumbing with declared `shaleyeah-mcp-client==0.1.0`; retain useful role mappings | Client/Geologist wheels and actual protected Geowiz connection pass; full source/review journey remains #671/#673/#674 |
| [risk-analyst/app/risk_analysis_mcp.py](../agents/risk-analyst/app/risk_analysis_mcp.py) | [#682](https://github.com/ryemyster/ShaleYeah/issues/682) | Installed client/context/provider/review helpers; exact source-bound joint-scenario work, native grading and qualified human private-record continuation replace the old wrappers |
| [legal-analyst/app/legal_mcp.py](../agents/legal-analyst/app/legal_mcp.py) | [#683](https://github.com/ryemyster/ShaleYeah/issues/683) | Installed client/context/provider/review helpers; exact provisions and backend-computed citations, actual memo grading and qualified private-record continuation replace the old wrappers; legal clearance remains human-owned |
| [market-analyst/app/market_mcp.py](../agents/market-analyst/app/market_mcp.py) | [#684](https://github.com/ryemyster/ShaleYeah/issues/684) | Installed-client role methods bind exact scenario work/context/review; old global wrappers and inline evals are replaced by actual-output and native/independent-package checks |
| [title-analyst/app/title_mcp.py](../agents/title-analyst/app/title_mcp.py) | [#685](https://github.com/ryemyster/ShaleYeah/issues/685) | Installed-client typed methods, current three-source access, retained native context and qualified private-review continuation replace the old guess wrappers; professional title authority remains outside the technical fixture |
| [drilling-engineer/app/drilling_mcp.py](../agents/drilling-engineer/app/drilling_mcp.py) | [#686](https://github.com/ryemyster/ShaleYeah/issues/686) | Typed installed-client tools, exact three-source facts, retained native context and qualified private engineer review replace unsupported program/cost/risk wrappers; no operational authority |
| [development-planner/app/development_mcp.py](../agents/development-planner/app/development_mcp.py) | [#687](https://github.com/ryemyster/ShaleYeah/issues/687) | Typed installed-client operations, exact plan/corpus/policy inputs, retained native context, independent schedule/resource/quote/progress checks and qualified owner review replace the generic wrapper/default paths; adopted-plan and execution authority stay human-owned |
| [research-analyst/app/research_mcp.py](../agents/research-analyst/app/research_mcp.py) | [#688](https://github.com/ryemyster/ShaleYeah/issues/688) | Installed native model/context/review helpers and owned source/citation/coverage qualification in #688; generic dispatcher and inline shape-only evaluation removed |
| [infrastructure-planner/app/infrastructure_mcp.py](../agents/infrastructure-planner/app/infrastructure_mcp.py) | [#689](https://github.com/ryemyster/ShaleYeah/issues/689) | Installed native model/context/review helpers and owned source/capacity/geographic/cost qualification in #689; generic planner/dispatcher and inline shape-only evaluation removed |
| [investment-chair/app/decision_mcp.py](../agents/investment-chair/app/decision_mcp.py) | [#690](https://github.com/ryemyster/ShaleYeah/issues/690) | Installed native model/context/source/evaluation/review helpers in #690; named tools preserve original specialist revisions, supplied mandate comparisons, dissent and exact private human review. Generic dispatcher/keyword planner and obsolete inline/shape evals are removed |

The #576 inventory baseline counted **1,276 lines** in the ten files, including useful role mappings. Delete
duplicated protocol machinery after the owning role passes; a thin role adapter
may keep its filename if it only declares that role's mappings. The PR must
identify the exact retained and removed behavior. #679 is not a fleet migration.
It depends on session lifecycle [#668](https://github.com/ryemyster/ShaleYeah/issues/668),
schema/error preservation [#677](https://github.com/ryemyster/ShaleYeah/issues/677)
and authenticated MCP entry [#678](https://github.com/ryemyster/ShaleYeah/issues/678).

The fourteen native role owners are registered by #691 in `scripts/ci-units.mjs`.
The empty generic-caller selection/job/driver and the SDK's repository-ownership
wrapper tests are removed together with the version-two CI plan. Real installed
MCP HTTP/auth/session tests remain in their owning packages and required jobs.
The obsolete shared TypeScript runtime and its public API disposition remain
owned by #692.

## SDK source and public exports

[sdk/src/index.ts](../sdk/src/index.ts) exports the retained TypeScript SDK 0.4
surface. The refreshed #692 audit of tracked imports/re-exports and literal
namespace/dynamic/require consumers found no production consumer of the eight
retired modules outside that subsystem. The original evidence below is retained
with links to the accepted pre-deletion revision. Actual migrated employees use
installed Python helpers; supported MCP/domain/model/review utilities remain.

The SDK is public. Repository caller absence does not establish absence of an
external consumer. [SDK 0.4 migration](../sdk/MIGRATION.md) deliberately removes
all 66 former runtime values/types and supplies replacement boundaries without
a hidden shim. External consumers retain a pinned 0.3 artifact/checkout until
migrated. This change does not publish or delete registry versions. Clean-build
and real archive checks prevent old compiled modules from surviving source removal.

| Tracked path under `sdk/src/` | Observed caller or evidence | Decision / owner and gate |
| --- | --- | --- |
| [agent-loop.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/agent-loop.ts) | Barrel exports `runAgentTask`, `buildAgentTranscript`, `parseAgentJsonResponse`; `sdk/tests/agent-loop.test.ts` exercises loop/parser; no tracked production call found outside module | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [context-store.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/context-store.ts) | Four employee loops + shared loop + their tests; process-local map of appended strings | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [runtime.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/runtime.ts) | Four runtime factories, shared loop types, identity tests; `redactSensitive` used internally and publicly exported | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [service.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/service.ts) | All four employee endpoint factories construct `LocalAgentEndpoint` | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [async-job.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/async-job.ts) | Four loops + shared loop; compatibility types/timing constants and an unsupported default; #722 deletes the anonymous raw protocol path, preserving trusted injected adapters | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [compensation.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/compensation.ts) | Four loops + shared loop call registry; registration observed in tests, not production handler setup | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [contracts.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/contracts.ts) | Four employee imports, runtime/service/loop; public legacy runtime/transport interfaces, distinct from `contracts/` business records | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [errors.ts](../sdk/src/errors.ts) | Current MCP client, server/factory and error tests use the typed classes and failure classifiers | Keep: supported executing-boundary error handling; no runtime-only export remains in this file |
| [llm-client.ts](../sdk/src/llm-client.ts) | Econobot and Curve-smith retain explicit host-configured optional synthesis consumers; SDK client tests remain | Keep this supported optional API. Configured model-provider adapters and native Python employee providers remain separate; deterministic tools need no model key |
| [mcp-server.ts](../sdk/src/mcp-server.ts) | `ServerFactory` constructs base used by all 14 MCPs; owns dispatch and transport | Keep: #668/#677/#678 supply sessions, schemas/errors and configured HTTP identity/scopes; [access migration](../sdk/docs/http-access.md) requires explicit launchers/client credentials. #670/#673/#674 still own source/review/extraction qualification |
| [server-factory.ts](../sdk/src/server-factory.ts) | All 14 MCP entrypoints; `createAnalysisTool` wraps domain results | Keep/refactor metadata in [#710](https://github.com/ryemyster/ShaleYeah/issues/710); preserve zero/absence. Schema/error work remains #677 |
| [canonical-model.ts](../sdk/src/canonical-model.ts) | Public domain schemas with retained validation/consumer controls | Keep the domain API; it is not the portable employee record contract or professional qualification evidence |
| [types.ts](../sdk/src/types.ts) | Current domain/parser/server types and supported public library surface | Keep domain types; old employee/runtime configuration is removed from the distinct retired contracts.ts module |
| [file-detector.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/file-detector.ts), [file-integration.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/file-integration.ts) | `MCPServer` creates `FileIntegrationManager`, which calls detector/parsers; `file-formats.test.ts` exercises integration | Deleted in SDK 0.5 / #813: no server used it and it returned placeholder records for most formats. Servers read through `@shaleyeah/connectors` and own their reviewed parsers; replacement boundaries are in MIGRATION.md. Format decisions are #852. |
| [file-utils.ts](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/sdk/src/file-utils.ts) | Public barrel export; only self-calls within `FileUtils` found in tracked source, no production import or dedicated test | Deleted in SDK 0.4 / #692 after accepted role replacements; complete public retirement list and replacement boundaries are in MIGRATION.md. Source, export, stale-output and packed-archive controls cover removal. |
| [parsers/las-parser.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/parsers/las-parser.ts) | File manager; LAS parser tests cover missing file/minimal LAS 2.0 output shape | Deleted in SDK 0.5 / #813: no server used it and it returned placeholder records for most formats. Servers read through `@shaleyeah/connectors` and own their reviewed parsers; replacement boundaries are in MIGRATION.md. Format decisions are #852. |
| [parsers/excel-parser.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/parsers/excel-parser.ts) | File manager; Excel tests check missing XLSX/minimal CSV shape | Deleted in SDK 0.5 / #813: no server used it and it returned placeholder records for most formats. Servers read through `@shaleyeah/connectors` and own their reviewed parsers; replacement boundaries are in MIGRATION.md. Format decisions are #852. |
| [parsers/gis-parser.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/parsers/gis-parser.ts), [types/shapefile.d.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/types/shapefile.d.ts) | File manager; GIS tests check missing files/basic GeoJSON shape; declaration supports shapefile dependency | Deleted in SDK 0.5 / #813: no server used it and it returned placeholder records for most formats. Servers read through `@shaleyeah/connectors` and own their reviewed parsers; replacement boundaries are in MIGRATION.md. Format decisions are #852. |
| [parsers/segy-parser.ts](https://github.com/ryemyster/ShaleYeah/blob/507a8fe8ffed62489aea6b9fc68758a4e9600203/sdk/src/parsers/segy-parser.ts) | File manager and advertised supported SEG-Y capability; no dedicated `parsers-segy.test.ts` in tracked tests | Deleted in SDK 0.5 / #813: no server used it and it returned placeholder records for most formats. Servers read through `@shaleyeah/connectors` and own their reviewed parsers; replacement boundaries are in MIGRATION.md. Format decisions are #852. |
| [identifier.ts](../sdk/src/identifier.ts) | All 14 MCP entrypoints; `identifier.test.ts` | Keep bounded normalization/pagination helpers; role owners must not treat fuzzy ID similarity as source identity or permission |
| [mutual-exclusivity.ts](../sdk/src/mutual-exclusivity.ts) | Geowiz and Econobot input checks; `mutual-exclusivity.test.ts` | Keep tested input-choice utility; #677 preserves failures over MCP |
| [index.ts](../sdk/src/index.ts) and [package.json](../sdk/package.json) | Root import/type surface, workspace dependency/packaging entry | Refactor exports/dependencies in each owner PR; #692 audits final unused legacy exports, #674 proves needed utilities install outside the monorepo |

The JSON-fence regex finding in `sdk/src/agent-loop.ts` was repaired in
[PR #705](https://github.com/ryemyster/ShaleYeah/pull/705), merge
`c56c750444cd067db3b5367e661282e68db2a7c2`. Current parsing trims and slices outer
fences instead of using the reported backtracking expressions. Keep
`sdk/tests/fixtures/json-fence-stress.ts` while that parser exists. #692 removes
its export/test/worker only with the parser's supported API disposition; any
replacement parser needs its own long-whitespace/literal-fence regression.
Inventory closure does not reopen, dismiss or suppress that security finding.

## Independently useful domain servers

Keep these tool packages, their source, package metadata and meaningful tests.
They remain TypeScript; replacing an employee does not retire its MCP. Each
entrypoint imports `ServerFactory`/`runMCPServer` and domain handlers, and each
has `tests/`. Those facts establish active implementation, not professional
correctness. Role issues own professional fixtures and minimum contract wiring;
independent algorithm defects get their own repair PR before role qualification.

| Tool source unit | Retain candidate | Qualification / repair owner |
| --- | --- | --- |
| [servers/geowiz/src/](../servers/geowiz/src/) | Well-log/file handling and formation analysis | #671 input provenance; #670 connectors; #674 extraction/format limits |
| [servers/econobot/src/](../servers/econobot/src/) | Explicit cash-flow NPV/IRR/payback and scenarios | #711 numerical/missing-input repair, then #680 economist/expert cases |
| [servers/curve-smith/src/](../servers/curve-smith/src/) | Versioned finite Arps volume and actual analog/scenario type curves; existing file-fitting tools remain separately owned | #712 replaces fabricated type-curve/EUR paths; #681 still qualifies file parsing/fitting/quality and the employee |
| [servers/risk-analysis/src/](../servers/risk-analysis/src/) | Complete declared joint-state appraisal with independent arithmetic and policy coverage | #682 removes fixed category/correlation defaults, financial proxies, unseeded sampling and caller-selected writes. Deterministic enumeration needs no seed; field calibration, unsupported sampling and professional risk acceptance remain explicit limits |
| [servers/legal/src/](../servers/legal/src/) | Exact source/citation/applicability/coverage and private review contracts | #683 deletes default risk/cost/timeline and keyword derivations plus silent LLM fallbacks; qualified human legal judgment and independent source/artifact receipts remain required |
| [servers/market/src/](../servers/market/src/) | Dated EIA/host observations, explicit assumptions, source-bound scenarios and unreviewed advisory interpretation | #708 repairs source values; #684 adds exact task/source/review/qualification bindings and configured synthesis while retaining advisory queries |
| [servers/title/src/](../servers/title/src/) | Exact supplied instrument arithmetic, citations, scope/inventory exceptions and protected private recording | #685 binds current source/qualification/human revisions; no automated legal title opinion or complete county coverage |
| [servers/drilling/src/](../servers/drilling/src/) | Exact supplied program/cost/schedule/hazard/offset evidence and protected private engineer review | #686 deletes unsupported guesses and public fallback exports; quoted scope is not total well cost or operational approval |
| [servers/development/src/](../servers/development/src/) | Planning/phasing/progress tools | #687 dependency/schedule/cost assumptions and revision review |
| [servers/research/src/](../servers/research/src/) | Bounded collection, exact quoted-source witnesses and unverified interpretation | #709 removed fabricated fallback claims. #688 replaces the second server model runtime with source-bound ADK proposals, exact byte witnesses, current read/export rights, durable private context/review and independent qualification. |
| [servers/reporter/src/](../servers/reporter/src/) | Report assembly and input-faithful synthesis | #541 field/score mapping and human publication; independent redesign requires its own issue |
| [servers/qa-server/src/](../servers/qa-server/src/) | Eight observed checks on authorized normalized/work-product snapshots; immutable result reports | #716 replaces the unobserved server path; #542 still owns employee adoption and professional workflow cases |
| [servers/infrastructure/src/](../servers/infrastructure/src/) | Pipeline/facility/cost/compliance tools | #689 replaces source-free location/well-count heuristics and the second MCP model runtime with supplied capacity/unit, declared layer coverage, exact quote rounding, source requirements/conflicts, current rights and enrolled private review. Four useful tool names remain task-bound; no engineering/permit/capex authority is inferred. |
| [servers/decision/src/](../servers/decision/src/) | Investment/portfolio/bid analysis tools | #690 replaces second model/heuristic/arbitrary-path work with source-bound specialist-review/mandate, exact price/cost/funding and portfolio comparisons. Preserve original review limits and dissent; capital/transaction authority stays human owned. #675 keeps coordinator authority distinct |

### Known replacement blockers

These observations are defects or unqualified behavior, not an invitation to
keep them because tests currently pass. Fixtures/demo assumptions may remain
only behind explicit labeling and cannot become measured or approved evidence.

| Verified source behavior | Required replacement evidence | Owner |
| --- | --- | --- |
| [Private context export](../sdk/employee/shaleyeah_employee/context.py) could return checkpoint questions after expiry or revision changes during an authority await | Bind captured roots and records through the final grant; deny stale/corrupt content while preserving permitted projections, retention and #755 source-call bounds | #757 before #712/#681; all employee consumers retain the helper controls |
| Geowiz LAS formation/depth/default-pay/TOC heuristics | #671 deletes these on the initial LAS path; observations, explicit density assumptions, unknown conclusions and pinned independent controls replace them | Other format helpers remain outside the current reference path; #674 must qualify declared support |
| Econobot's guessed DCF/default-success and synthetic price paths are removed in #711 | One source-linked periodic cash-flow contract, independently checked NPV/IRR, residual and non-solution states; unreviewed interpretation cannot replace numbers | #711 numerical repair; #680 owns employee contract/context/review adoption |
| Curve-smith fixed-tier type curves, 1.5/0.6 percentile factors, wrong cumulative helper and its outer file-error tier fallback are removed in #712; old file-fit/proxy-quality and employee caller removed in #681 | Strict source/unit/time/horizon/cutoff contract, actual per-well fixed-b fit or explicit scenario, independent quadrature, unavailable uncertainty and unreviewed interpretation; #681 adds separate training/holdout diagnostics and independent synthetic employee references | #712 kernels remain unchanged; #681 binds current operator exports, actual employee output, context and human review. Field/professional accuracy remains unverified. |
| Market name-length production/cost/share, fixed-price fallbacks and unsupported narrative/volatility/confidence are removed in #708 | Actual series/units/observation dates, private host observations and explicit assumptions; canonical metrics stay independent of model output; missing/stale/denied data stays unavailable | #708 qualifies the backend repair; #684 owns exact employee source/context/eval/review and independent artifact/container evidence |
| Research default factories, keyword findings and source-count confidence | Removed in #709; exact captured quotes retain URL, dates, normalized-text hash and UTF-8 locations. Missing/stale/failed/uncited sources stay explicit; interpretation and identity remain unreviewed | #709 before #688 employee adoption |
| Retained Research host collector repeatedly scans malformed HTML with backtracking regexes; actual #688 merge CodeQL alert 57 and bounded child timeouts reproduced it | Forward-only text extraction, killable near-budget malformed cases, useful text/entity and source-cap controls, installed-export checks and actual merged CodeQL resolution | #800 immediately after #688, before #689 and final fleet/integrated acceptance; passing role fixtures do not waive this defect |
| SDK invented-confidence fallback removed in #710; existing role callers remain undeclared or mixed-scale | [Metadata contract and 47-call inventory](../sdk/docs/confidence-metadata.md) preserve zero and distinguish absence/invalid/unscaled scores; roles must declare tested scales and qualify score meaning | #710 qualifies the wrapper; listed role owners still required before #674/#691 |
| Reporter maps `geological.confidenceLevel` into `keyMetrics.netPay`; synthesis uses `economic?.confidence || geological?.confidenceLevel || 75` | Correct source field/units, zero/absence preservation and explicit score-scale mapping; narrow contract repair | #541; required before its role acceptance |
| QA threshold PASS/estimated coverage/template reports displaced in #716 | Eight source-linked checks, actual counts/denominators, UNTESTED/ERROR and recorded reports; package qualification metadata remains fixture-limited | #716 before #542; charter #538; no independent algorithm redesign hidden inside employee migration |
| Generic `ServerUtils.calculateConfidence` and role hardcoded scores | Score meaning, scale and professional calibration documented/tested; no confidence value grants approval | #666/#667 define evaluation machinery; each role owns output scoring correctness |

For numerical acceptance, the
[NumPy Financial IRR definition](https://numpy.org/numpy-financial/latest/_api_stubs/numpy_financial.irr.html)
provides an independent zero-NPV equation and examples for #711. Using that
reference does not mandate a new dependency or establish petroleum-economic
fitness. The previous fixed-tier type-curve comments supplied no evidence that fixed
multipliers are industry-standard statistical percentiles. #712 deletes that
claim and records its limited fixed-b method and provisional numerical evidence;
#681 still owns real-field fitting/model applicability and employee acceptance.

### Curve-smith repair decisions (#712)

| Surface | Decision | Evidence or remaining owner |
| --- | --- | --- |
| Fixed-tier type curve, identifier counting, fixed percentiles, wrong EUR helper and implicit GOR | Cut | Replaced in the actual tool template; legacy requests fail, independent numeric/stdio controls exercise the replacement |
| Finite modeled volume, actual analog histories and explicit scenarios | Refactor | `arps.ts`, `type-curve.ts`, `type-curve-tools.ts`; declared units/assumptions, diagnostics, source/synthetic labels and unavailable uncertainty |
| Configured `callLLM` interpretation | Keep with a constrained role | Optional host settings; numeric-only summary, unreviewed text and provider-failure controls; no numeric or approval authority |
| Old `analyze_decline_curve`, `assess_curve_quality`, `tools/decline-curve-analysis.ts` and legacy Reservoir Engineer caller | Deleted in #681, including generated module output; replaced by strict source-bound forecast tools and actual fit/holdout diagnostics | Independent known-parameter synthetic references cover units/time/integrals/diagnostics; source/authority/review controls remain mandatory. No field accuracy or reserves certification follows. |
| Copied prompt/direct SDK anti-stub tests and parent-relative test runner | Cut/refactor | Actual handler/numerical/native stdio tests and a package-local Node test command replace them |
| Full model selection, calibrated uncertainty, real-field/professional/whole-pair acceptance | Defer to named owners | #681, #693 and final human acceptance #694; no measured 80% accuracy or certification |

## Tests, scripts, documentation and optional coordination

| Path/surface | Caller/evidence | Decision / owning removal or enforcement |
| --- | --- | --- |
| [contracts/](../contracts/README.md), canonical schemas/bindings, ADRs and `contracts/fixtures/` | Portable Python/TypeScript validators and current policy/composition tests | Keep; these are business records, not a framework loop. Role/reference PRs implement runtime scenarios; passing validators cannot claim execution qualification |
| All fourteen employee package guards (`test_adk_project_shape.py` or `test_package_shape.py`) | Current native jobs run package guards; the shared inventory also rejects displaced npm/TypeScript agent surfaces | Keep/run the owning guard and full native suite; #691 registers every role and requires its actual result |
| Current role tests and `tests/eval/` | Native tool results, scoped context/source/review behavior and configured qualification replace the original import/wrapper shape-only checks | Keep meaningful current assertions and frozen labels; #691 owns complete role-job registration, while #693 qualifies the assembled candidate |
| Retired SDK loop/identity/async/performance tests, loop stress worker and four employees' TS tests | Their runtime/client consumers were displaced by accepted native role implementations | Deleted in role PRs and #692 with the corresponding implementation; surviving source, review, error, protocol and domain controls remain required |
| SDK parser/format/identifier/error/MCP tests and each `servers/<name>/tests/` | Current tool/utility behavior | Keep meaningful assertions; owning repairs replace tests blessing fabricated results. `sdk/tests/file-formats.test.ts` logs several parser results without asserting success, so it cannot certify every format |
| [scripts/run-tests.sh](../scripts/run-tests.sh) | The SDK discovers all current test files; MCP packages own direct package-local commands | Keep the SDK runner and empty-discovery failure. #691 removed stale exclusions and assigns complete MCP suites to selected owning jobs; independent installations retain their own executable checks |
| [scripts/add-perf-hints.mjs](https://github.com/ryemyster/ShaleYeah/blob/55218ea3432437c5f4376dae51113068130a7747/scripts/add-perf-hints.mjs) | One-off updater for old `agents/<role>/src/agent/index.ts`; refreshed search found no supported production/package/CI caller | Deleted in #692 with the retired manifest/configuration API and its schema-only tests |
| [pnpm-workspace.yaml](../pnpm-workspace.yaml), [pnpm-lock.yaml](../pnpm-lock.yaml), [turbo.json](../turbo.json) | Current TypeScript tool/SDK/workspace checks; Python employees use their declared native packages | Keep for TypeScript units. `agents/*` glob is not itself an agent npm implementation; package-local guards prevent one reappearing |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml), [reference qualification](../.github/workflows/reference-qualification.yml) | Workspace/SDLC checks, fourteen native employee/tool qualifications, isolated distributions and existing protected container journeys | #754 establishes conservative scheduling and strict selected-result gates. #691 audits all fourteen owners, publishes actual job/artifact outcomes and removes repeated complete MCP suites only when their owning jobs are selected. Full actual push/manual qualification remains required; local ignored hooks are not shared CI |
| [scripts/sdlc.mjs](../scripts/sdlc.mjs), its tests and [scripts/git-hooks/](../scripts/git-hooks/), [docs/sdlc.md](sdlc.md) | Shared sequential branch/PR/merged-check delivery contract | Keep; necessary process, not runtime bloat. Preserve Codex/Antigravity/Claude Code entrypoints |
| [.github/ISSUE_TEMPLATE/](../.github/ISSUE_TEMPLATE/), [scripts/check-issue-spec-template.mjs](../scripts/check-issue-spec-template.mjs) | Issue form and CI spec checks | Keep; each replacement needs one scoped issue and acceptance evidence |

### CI scheduling decisions (#754)

| Surface | Decision | Replacement or retained evidence |
| --- | --- | --- |
| Security scans, strict protection, SDLC receipts, coverage/native/source/review/distribution/container checks | Keep | Same checks for affected units and every full actual push/manual run; no professional approval follows from fixtures |
| Workspace job waiting behind every container job | Refactor; delete old dependency ordering in place | Early workspace feedback, then a protected final gate that checks every selected result despite failures/skips |
| Nine caller runners repeating setup | Deleted after all fourteen native roles adopted | #691 removes the last empty caller registry, job, driver and ownership-only SDK tests; complete native role jobs own qualification |
| Unrelated expensive PR qualification | Refactor; remove unconditional scheduling | [Impact policy](../scripts/ci-impact.mjs) uses complete revision-bound Git comparisons, explicit ownership and full fallback; unknown Markdown is not exempt |
| Implicit success from skipped/missing selected work | Replace | [Result gates](../scripts/ci-gates.mjs) bind effective inputs and require selected success; unaffected skips are recorded without new qualification |
| Prior artifact/body-edit reuse | Defer | No prior artifacts substitute for the current run. #691 delegates only selected, audited complete owning suites and keeps unselected/shared/unknown tests; #693 still qualifies the complete candidate |

These helpers belong to CI and are not imported by employee packages. #754 is a
separate output after #757 and before #712; this brought the ordered plan to 56 outputs.
| [orchestrator/src/index.ts](../orchestrator/src/index.ts), [orchestrator/package.json](../orchestrator/package.json) | Version-constant stub; unused workspace SDK dependency; no implemented Temporal workflow | #675 charter selects this optional unit; #676 replaces stub, unused workspace dependency and stale #362-only/full-deal assumptions with the bounded ADK/Python pilot. Don't present it as running or require it for employees |
| [README.md](../README.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/topology.md](topology.md), package README/`docs/`/CHANGELOG | Public setup, architecture, commands and support claims | Owner PR updates current behavior, deletes obsolete command/transport examples and records limits. #498 owns shared contributor setup, #578 portable support matrix, #692 final residue audit |
| Ignored local `.agents/`, `.claude/`, `AGENTS.md`, caches, `dist/`, `node_modules/`, `.venv/` | Local tooling/build/dependency artifacts, not tracked source in this ledger | Exclude from source-bloat/deletion claims and staging. No authorization to erase maintainer's local notes or preexisting files |

### Private-file allocation and native diagnostics (#788)

The shared [private reader](../sdk/src/private-json.ts) remains the executing
boundary for current owner-only configuration/source bytes. #788 replaces
allocation of the permitted ceiling on every lookup with allocation of the
observed size plus a growth sentinel. Keep the byte cap, exact length and final
metadata checks, private ownership/mode/link rules and strict decoding; no file
or authority result cache replaces those reads.

The Legal native fixture retains its actual source/context/model/qualification/
human-review journey and execution bounds. Fixed phase/count summaries replace
raw child failure prose. This required repair follows #684 and precedes #685,
bringing the ordered plan to 57 outputs while retaining all previous outputs.
Cold PR and merge qualification remain its acceptance gate.

## Mandatory replacement and extraction gate

Each owning PR includes a displaced-code table with **path, old behavior,
current callers, replacement evidence, deletion or retained-adapter reason,
owning issue and expiry**. No old reasoning loop remains beside ADK after an
employee's acceptance. No migrated employee adds an npm/package.json/tsconfig or
`src/agent` surface. The existing package-shape guards enforce those absences
when run; #577/#691 must enforce them in shared required checks.

1. **Control:** install/build/run/test the employee and MCP separately outside
   this checkout using declared, versioned dependencies. Copying a folder with
   `workspace:*` or parent-relative test scripts is insufficient. Preserve
   useful parsers/calculations only with input/output/format correctness evidence.
2. **Edge:** search imports, public exports, package/workspace locks, start/build/
   test/eval commands, CI, fixtures and docs for removed symbols/paths. Exercise
   missing data, tool/model errors, cancellation, restart, changed revisions and
   stale/malformed sources. If a supported caller remains, retain an explicitly
   expiring adapter and do not claim final deletion.
3. **Authority boundary:** accepted replacement must enforce trusted identity,
   source/task access, exact-revision human review and redacted durable audit at
   the executing backend. Preserve useful old regression requirements even
   where current optional scopes/approval booleans are insufficient. Deterministic
   guards, domain-expert correctness and optional configured LLM rubric scores
   are distinct evidence; generated prose cannot promote memory or authorize
   legal/capital/publication actions.
4. **Composition:** run required combinations from
   [ADR 0004](../contracts/docs/0004-composition-conformance.md), including generic
   client → our MCP and compatible external tool → our employee. Record actual
   protocol/dependency versions and computed evidence digests. An employee must
   work without its paired MCP or a coordinator where the declared contract allows.
5. **Documentation:** update package install/run/config/review/eval/support docs
   and changelogs in the same PR. Remove obsolete instructions/tests with their
   path; keep a historical changelog as history, not a live command contract.

#674 proves the first reference pair's extraction/composition envelope; later
role PRs prove their own. #692 verifies final shared runtime/public-export/command
cleanup after the last role migration. #691 requires fleet qualification,
#693 assembles the exact develop candidate, and #694 records human acceptance.
None of those acceptance results is supplied by closing this inventory issue.

## How to refresh this ledger

Run from the repository root. `git ls-files` enumerates tracked source; `rg`
searches it for callers and obsolete symbols. Review tests and public metadata
alongside the results; search absence alone is not public-API compatibility.

```bash
git ls-files agents sdk servers orchestrator scripts .github
rg -n 'runAgentTask|LocalAgentRuntime|LocalAgentEndpoint|ContextStore|defaultAsyncJobPoller|CompensationRegistry' agents sdk/src sdk/tests servers orchestrator docs
rg -n 'package.json|tsconfig.json|biome.json|dangling_npm' agents/*/tests/test_adk_project_shape.py
rg -n 'workspace:|run-tests.sh|src/agent|dist/agent' sdk/package.json agents/*/package.json servers/*/package.json orchestrator/package.json pnpm-workspace.yaml
```

For each Python employee, run its documented project-shape check from that
package, for example `uv run pytest tests/test_adk_project_shape.py`. #576 also
verified the existing absence guards against temporary forbidden-file controls;
it did not change those tests. Negative controls use temporary copies, not real
employee package files. Re-run after each migration and update the affected row.

## Provider replacement in #669

Deleted Geowiz’s hardcoded Anthropic call, missing-key/model-error demo synthesis,
TOC/recommendation replacement helpers and obsolete live-key anti-stub tests.
The remaining `deriveDefaultFormationProperties` export and its utility tests
are deleted in #671 with unsupported LAS interpretation heuristics and fitted QC.
SDK `callLLM` remains an explicit compatibility entry
point for remaining server callers; the original four TypeScript employee callers
are removed by #541/#542/#680/#681, with shared API disposition
owned by #692/#576. Native reference adapters and dependencies are pinned.

Research adoption (#688) deletes `servers/research/src/tools/{market-research,competitive-analysis,research-evidence}.ts`, the generic Python dispatcher and obsolete inline eval data. Collection/HTML utilities remain in `src/collection.ts`; no other employee or shared model utility is removed. Public tool purposes remain but now require exact task references and host-configured source authority; arbitrary model-selected source/output locators are rejected.

Infrastructure adoption (#689) deletes `servers/infrastructure/src/tools/{pipeline,facilities,cost-estimation,compliance}.ts`, the monolithic heuristic/shim exports, fake-key and signal tests, the generic Python dispatcher/keyword planner and obsolete inline evaluation. Shared installed model/context/source/evaluation/review components own the common contracts. The SDK remaining-wrapper compatibility registry also releases Infrastructure to its employee-owned named-tool/external-peer job, with a regression against current CI owners. Frozen R2 labels preserve R1 draft bytes and separate actual captures; source/wheel/archive and production-only clients verify the independently installable pair.

Investment adoption (#690) removes the last generic Python dispatcher and its SDK wrapper-parity cases. The required native Investment job owns named tools, independent peers, actual output, context/source/review and source/wheel/production archive qualification. The CI caller list is empty; the old shared empty caller-driver scaffold is explicitly pending the fleet/global cleanup in #691/#692 and supplies no qualification evidence. Shared protocol/authentication tests remain required. The original 42 R1 semantic labels are unchanged; R2 fixes schema metadata and adds one mandatory common provenance boundary, with the original bytes and revision timing retained.

#692 also removes the obsolete manifest-writing `scripts/add-perf-hints.mjs` and
its displaced schema-only SDK tests. The retired loop parser and its dedicated
stress worker leave with that complete public API; retained domain/parser/result
and source-security controls remain. Research's HTTP example now maps the two
current advisory tools (policy r2) instead of retired planning names, with an
actual registry/scope conformance test. Its full declared HTTP journey remains
part of #693. Old mandatory backend model-key samples are replaced by current
private binding variables; genuinely optional model consumers remain documented.
