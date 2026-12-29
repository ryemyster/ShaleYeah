# SHALE YEAH architecture

SHALE YEAH augments an oil-and-gas evaluation team with 14 specialist employees.
Each agent has a job and human owner; it prepares evidence and work products for
review. A tool server supplies bounded domain tools and data hooks. Either unit
can be used independently through its supported interface.

[ADR 0001](adr/0001-durable-employee-contracts.md) defines target boundaries and
migration rules. [topology.md](topology.md) describes the target topology;
[mvp-release-plan.md](mvp-release-plan.md) gives issue order and acceptance gates.
This page describes current implementation and gaps.

## Current building block

The Geologist is an ADK (Agent Development Kit) Python package. Its configured
MCP (Model Context Protocol) wrapper calls independently runnable Geowiz over
HTTP. Geowiz processes domain inputs; the agent selects tools and prepares work.

```mermaid
flowchart LR
    Human[Human operator] --> Agent[Geologist: ADK / Python]
    Agent --> Client[Installed Python MCP client]
    Client --> Server[Geowiz: MCP / TypeScript]
    Server --> Logic[Domain tools / parsers / configured sources]
```

Geologist does not import Geowiz TypeScript source. Its thin role adapter calls
the versioned [Python MCP client](../sdk/python/README.md) at a validated endpoint.
#679 supplies installed-wheel isolation, dedicated credential references,
safe typed failures and bounded setup retries without post-dispatch replay.
#668 supplies tested
independent HTTP protocol/transport lifecycles. #677 supplies declared-schema,
structured-result and genuine-failure boundary checks in the SDK/Geologist;
the shared client preserves those result checks. #678 requires
configured identity/scopes/audit at HTTP entry, including direct external clients
on each request. #722 replaces the session transport with explicitly selected
stateless exchanges. See [HTTP access](../sdk/docs/http-access.md).
Transport metadata is not authority, and a valid result is not a professional judgment.

[ADR 0004](../contracts/docs/0004-composition-conformance.md), delivered by #572,
specifies our/third-party employee and MCP combinations, standalone use and optional
coordination. #722 selects MCP 2026-07-28 for stdio and Streamable HTTP;
previous 2025-11-25 receipts remain historical evidence. All fourteen native employee locks use ADK 2.17.1 and the installed Python MCP 2.4.0 client. TypeScript uses server/client 2.6.0 and Node adapter 2.1.3 with explicit modern options. The role jobs qualify their declared offline technical paths; professional/operator acceptance remains separate.
A2A remains unconfigured and unqualified. Executed external employee record cases
prove structure/binding; future adapter scenarios define discovery, error, scope,
review, cancellation and credential acceptance checks.

The agent requests ADK confirmation for `save_geowiz_finding`. That flag does
not prove authenticated revision-bound professional review or restart recovery.
Its development manifest declares in-memory sessions. The
[retained embedding runtime](../agents/geologist/docs/WORKING_CONTEXT.md) now
provides native ADK/SQLite context, current-source checks and scoped recovery;
authenticated review/revision/private save resume uses the [Geowiz review adapter](../servers/geowiz/docs/HUMAN_REVIEW.md). The reference reasoning/synthesis path uses
explicit, qualified [model profiles](model-providers.md) with independent judge configuration;
[provider setup](model-providers.md) states its fixture qualification and limits.

Geowiz now separates source authority from model/tool authority through the
[connector runtime](../connectors/README.md). Server-owned grants bind the
customer, asset, task/revision, employee and operator. Actual LAS/CSV bytes,
source revision, age and units are checked before publishing canonical provenance;
Geowiz's LAS handlers parse private snapshots. Audit persistence is required.
The [initial LAS review packet](../servers/geowiz/docs/LAS_REVIEW.md) carries
source hashes, observed curve coverage, explicit density assumptions and unknown
geological conclusions. The model may add an unreviewed cited annotation;
it cannot replace deterministic measurements or approve interpretation.
Geowiz also describes approved maps, tables, databases and feeds through one tool,
without interpreting them; [formats and public data](../servers/geowiz/docs/FORMATS.md)
records every format's decision. Any other format is refused. Existing
source-independent helper APIs are not an access boundary.

The Reporter now uses the same installed helpers through its own role factory.
Its source interface reads reviewed business artifacts, preserves literal values
and requires exact qualified human review before private release. It does not
certify disclosures or send reports externally. See the [Reporter package](../agents/reporter-agent/README.md).

The [Quality Assurance employee](../agents/quality-assurance/README.md) lets its backend run the approved
rules on the exact permitted files, and explains what they found. A file that is missing, changed or broken is part of
the result, and what cannot be checked is never a pass. A result is kept as it was observed. The employee proposes a
repair, a delay or an exception within the owner's policy. Installed qualification and the approval of an enrolled data
owner, or of a policy that the owner wrote, bind private recording to exactly this proposal. This corrects no data,
certifies nothing and releases nothing. See [how it is built](../agents/quality-assurance/.agents-cli-spec.md).

The [Economist](../agents/economist/README.md) preserves exact financial source,
assumption and scenario revisions in its own scoped context. Econobot owns the
qualified cash-flow solver and exact human scenario-review/private-save gate.
The installed evaluator grades the employee's actual returned JSON against
independent financial references and current backend observations. It does not
certify a forecast, fiscal model or capital decision. Private checkpoint lineage
preserves completed review history across restart without reviving a retired record.

The [Reservoir Engineer](../agents/reservoir-engineer/README.md) retains its own
source-bound production context. Curve-smith reconciles exact history, operating
basis and forecast-assumption JSON exports, or a history imported from published monthly
production, using source profile 0.2.0, while
employee work/context remains 0.1.0. Existing qualified Arps/type-curve kernels
produce finite forecasts and actual training/holdout diagnostics. An independent
Python verifier checks the returned work against known-parameter synthetic
references. Private save requires installed packet-bound qualification and an
exact human engineering decision; it cannot classify reserves or approve capital.

The [Title Analyst](../agents/title-analyst/README.md) uses three exact supplied
examination/instrument/policy exports, retains its own scoped context and proposes
instrument-cited observations. The backend owns exact rational ownership/NRI
arithmetic, original-text citations and explicit coverage/conflict blockers.
Published ownership records stand beside the instruments and prove no share.
Installed qualification and the approval of an enrolled title reviewer, or of a policy that the
owner wrote, bind private recording to the exact current packet. This does not confer title clearance, legal authority
or professional acceptance. Source, wheel and archive checks prove independent
installation and protocol use.

The [Legal Analyst](../agents/legal-analyst/README.md) uses exact matter, document and
checklist exports, and federal regulations in files of their own. It proposes cited requirements,
exceptions, conflicts and questions. The backend finds every quote, checks what the operator
declared about place, activity and date, and keeps gaps and conflicts visible. Installed
qualification and the approval of an enrolled legal reviewer, or of a policy that the owner wrote,
bind private recording to the exact current memo. This gives no legal clearance or advice.

The [Market Analyst](../agents/market-analyst/README.md) uses an exact mandate, the operator's price
series and price assumptions, and prices that EIA publishes in files of their own. It explains dated
comparisons and the operator's scenarios. The backend does all arithmetic, keeps a benchmark, a
published average and the operator's price apart, and leaves a missing price missing. Installed
qualification and the approval of an enrolled commercial owner, or of a policy that the owner wrote,
bind private recording to the exact current packet. This approves no price deck, trade, contract or bid.

The [Drilling Engineer](../agents/drilling-engineer/README.md) uses the exact design, documents and policy
of the operator, and wells that an agency publishes in files of their own. It explains depths, quoted costs, days, hazards
and offsets. The backend keeps measured and true vertical depth, units and datums apart, does all arithmetic, finds every
quote, and leaves a missing value missing. Installed qualification and the approval of an enrolled drilling engineer, or
of a policy that the owner wrote, bind private recording to the exact current packet. This approves no design, spud,
field work, well control, safety or capital.

The [Development Planner](../agents/development-planner/README.md) uses the exact plan, documents and policy of
the operator, and permit dates that an agency publishes in files of their own. The backend schedules the supplied options
in the operator's order of priority, keeps infeasible ones with their reason, adds quoted costs exactly, and compares only
what was reported. Installed qualification and the approval of an enrolled asset owner, or of a policy that the owner
wrote, bind private recording to the exact current packet. This adopts no plan and approves no funding, vendor or field work.

## Packages and dependency boundaries

The [Risk Analyst](../agents/risk-analyst/README.md) uses exact register, operator-policy
and complete joint-scenario JSON exports, and tables of past events as evidence. Risk Analysis calculates assumed loss
and dependence, preserves missing/conflicting evidence and severe-risk blockers,
and enforces installed qualification plus the approval of the enrolled risk owner,
or of a policy that the owner wrote, before private recording. Native context/provider/client/review helpers remain installed
dependencies; actual output is checked independently. The initial deterministic
method does not establish field probability calibration, NPV/IRR, compliance or
capital authority. Independent package/container results retain their own receipts.

| Area | Current responsibility | Target boundary |
| --- | --- | --- |
| `contracts/` | Canonical JSON Schema 0.1.0, generated TypeScript types and Python/TypeScript validators for employee records | Extractable business contracts independent of agent, tool, model and storage adapters |
| `connectors/` | Installed read-only transport (file, HTTPS, S3, SFTP), sign-in and format plug-ins, with readers for [maps, tables, logs and seismic](../connectors/README.md#geological-formats), scoped current grants, verified source artifacts and private parser snapshots; read by the servers of started milestones. The others still check their own files, and move here in their own milestones | Extractable source runtime independent of agent, model, warehouse and orchestration |
| `sdk/employee/` | Scoped context, model adapters, credentials, events, native ADK runtime and protected review client. The service [checks each answer](../sdk/employee/docs/SERVICE.md#check-each-answer) against the tool results before a person reads it, with the rules of `evaluations`. The [service host](../sdk/employee/docs/SERVICE.md), [attached tools](../sdk/employee/docs/TOOLS.md), [skills](../sdk/employee/docs/SKILLS.md), [memory](../sdk/employee/docs/MEMORY.md) and [learning](../sdk/employee/docs/LEARNING.md) are used by the Geologist, the Reservoir Engineer, the Economist, the Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee | Extractable employee runtime with an optional ADK adapter and no employee imports; a role supplies its agent, skills, model settings and tool connection |
| `agents/<role>/` | Specialist tools/reasoning and ADK/Python assets | Independent employee with versioned job/task/product/context/review/eval contracts |
| `servers/<name>/` | 14 TypeScript MCP servers with domain handlers and data hooks | Independent permitted-client interface, its own adapters and access enforcement |
| `sdk/` | TypeScript contracts, models/parsers, MCP, source, review and event helpers, and the model runtime of a server | Small contract artifacts/bindings separated from installed utilities/adapters |
| `sdk/python/` | Independently buildable `shaleyeah-mcp-client`; used by all fourteen employees | Installed protocol adapter with no ADK/domain/root source imports |
| `orchestrator/` | Version-constant stub with a workspace SDK dependency | Optional Chief of Staff unit; #675 charter selects bounded ADK/Python pilot implemented in #676 |

All fourteen agents have ADK manifests: Geologist, Economist, Reservoir Engineer, Reporter, Quality Assurance, Risk Analyst, Legal Analyst, Market
Analyst, Title Analyst, Drilling Engineer, Development Planner, Research Analyst,
Infrastructure Planner and Investment Chair. Each role now has its source-bound employee workflow and owning qualification job; exact merged acceptance is recorded in its issue.
Fleet qualification is accepted through #691 (PR #807, merged `55218ea`). Runtime cleanup #692 is accepted through PR #808 (`c54567c`). Final integrated technical acceptance was #693; the [qualification runbook](mvp/technical-qualification.md) binds installed HTTP, composition, native and actual-job evidence without replacing the role evaluators.
See the [complete role/server map](mvp-release-plan.md#complete-employee-coverage).

All fourteen employees use their installed ADK/Python implementation. The
TypeScript SDK's public surface supplies MCP, model, event, source and review
helpers. It reads no source files. Employee reasoning and durable context belong to their
owning Python packages; tool servers enforce source and protected-operation
rights at the executing boundary. The [SDK migration](../sdk/MIGRATION.md)
records the breaking public API disposition and the
[legacy ledger](legacy-migration-ledger.md) retains the original consumer audit.

Every unit needs install/run/check docs and declared dependencies. #674 and role
PRs verify extraction; moving a folder alone does not prove independent operation.
The [deployment support guide](deployment-support.md) records current no-key
reference checks, actual ports/config/data paths, durable-state/review gaps and
optional-host qualification. #722 removes HTTP transport sessions. Geowiz still
owns source/review stores and writes findings; request portability does not
qualify a shared database, replica deployment or concurrent write topology.

## Context, evaluations and trust

[`contracts/`](../contracts/README.md) defines employee charters, task assignments,
work products with evidence/assumptions, bounded context manifests, review requests
and review decisions. Both language bindings validate the same fixtures; exact
version checks reject unsupported records. Expected scope/revision comparisons
and a separately supplied policy check support callers without granting authority.
Roman display names are separate from employee, role and capability IDs.

Geologist adopts these records in its scoped durable catalog and host-bound
metadata hooks. Its native session adapter rechecks original history references;
current model input comes from bounded selected records and the current turn.
The Geologist reference now has enrolled backend review and exact-revision
private save/continuation, including rejected stale/replayed decisions and
current source grants. These technical fixture controls do not supply actual
operator data or professional interpretation acceptance.
[ADR 0003](../contracts/docs/0003-authority-and-review.md), delivered by #573,
specifies trusted identity and exact-revision review. #678 supplies HTTP entry;
#672 supplies durable context; #673 supplies enrolled exact-revision human review and transactional private save/continuation. [Evaluation profiles](../evaluations/README.md) and trusted metrics are delivered
by #666; #667 adds portable reports and the Geologist-local ADK trace adapter.

Durable employee context is implemented by the installed Python helper. Native
ADK sessions are distinct from retained employee context and reviewed shared
knowledge. [ADR 0002](../contracts/docs/0002-context-lifecycle.md), delivered by
#571, defines private ownership, reviewed handoffs, bounded retrieval, compaction,
invalidation and export/deletion. Geologist's local adapter enforces fresh
scope/source/review checks, source metadata revisions separate from byte identity,
transitive invalidation, original-expiry restore, deletion markers, native history
purge and sealed full-input byte/token gates. Reviewed findings can outlive a task in a separate
[employee memory](../sdk/employee/docs/MEMORY.md) (#823) that only a reviewer can change. The
same thirteen employees use it. Warehouses, vectors and
hosted memory are optional adapters selected through measured qualification.

[Production scorecards](../evaluations/docs/scorecards.md) (#834) follow approval, rework, review time and later
faults per employee, model and skill version, from content-free local records. Too little evidence
is never a pass. The Geologist, the Reservoir Engineer, the Economist, the Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee supply them.

A reviewer's corrections can become [lessons](../sdk/employee/docs/LEARNING.md) (#826), which a person
approves before the employee sees them. An owner can let a [policy](../servers/geowiz/docs/AUTONOMY.md)
approve routine private findings (#831) and [forecasts](../servers/curve-smith/docs/AUTONOMY.md) (#862) and [scenarios](../servers/econobot/docs/AUTONOMY.md) (#872) and [risk appraisals](../servers/risk-analysis/docs/AUTONOMY.md) (#882) and [title packets](../servers/title/docs/AUTONOMY.md) (#892) and [legal memos](../servers/legal/docs/AUTONOMY.md) (#902) and [market packets](../servers/market/docs/AUTONOMY.md) (#912) and [drilling packets](../servers/drilling/docs/AUTONOMY.md) (#922) and [development packets](../servers/development/docs/AUTONOMY.md) (#932) and [infrastructure packets](../servers/infrastructure/docs/AUTONOMY.md) (#942) and [investment packets](../servers/decision/docs/AUTONOMY.md) (#982) and [research packets](../servers/research/docs/AUTONOMY.md) (#952) and [dispositions](../servers/qa-server/docs/AUTONOMY.md) (#962). [ADR 0005](../contracts/docs/0005-owner-autonomy.md) lists the
decisions that no policy can take over.

Existing shape tests/eval assets are foundational. Configurable job scorecards are implemented in the independent
[evaluation package](../evaluations/README.md); portable run results and reference
promotion gates from #577 are implemented. Fleet qualification is accepted in #691. Each role needs
professional cases and human acceptance; importing an agent is not job-quality
evidence.

ADR 0003 requires the executing backend to enforce identity, scopes, exact
input/product/action review, source rights and redacted durable audit. Its
reference cases validate current contract comparisons and specify future
execution failures; they do not install that enforcement. #678 supplies ingress,
while #673 and connector/provider/context owners implement the remaining
operation-specific policy. Namespace strings, prompts,
caller approval booleans and transport session IDs cannot grant authority.
The retired runtime trusted optional caller scopes and an approval boolean.
Its checks did not establish protection on current ADK-to-MCP paths. The
shared MCP HTTP boundary requires explicit verified identity/scopes/audit;
source rights, domain-review grants and actual issuer/TLS deployment still need
their qualification owners. All fourteen employees use the installed
credential-aware client; role qualification remains separate from wire compatibility.

## Correlated employee events

[Employee events](employee-events.md) connect task, context, work, tool, model,
evaluation and review observations. Contracts 0.3.0 owns their separate 0.1.0
schema/redaction profile. The TypeScript SDK and Python client own portable
emitters/JSONL; the client now depends on portable contracts. Geologist's native
ADK callbacks and Geowiz's trusted MCP binding are the reference producers.
Configured/observed model revisions and human review/rework measurements remain
distinct. Required export failure blocks before dispatch and reports uncertain
effects afterward; logs do not grant approval or certify task completion.

## Optional coordination

`orchestrator/src/index.ts` has no Temporal workflow or fleet-wide deal pipeline.
Employees run without it. Chief of Staff initially coordinates Geologist and
Research Analyst within declared authority. The [#675 charter](chief-of-staff-role.md)
keeps Investment Chair separate for advisory investment synthesis and the human
owner accountable. #676 implements that pilot; no coordinator runtime exists yet.

Framework/model/protocol upgrades are reviewed adapter changes. Business contracts
stay language-neutral and versioned; accepted releases pin tested dependencies
and model/profile versions. ADR 0001 defines compatibility, deprecation and
upgrade checks. Automatic latest-model promotion and mandatory provider/cloud
dependencies are outside the target architecture.

## Reference model bindings

The Geologist, the Reservoir Engineer and the Economist, with their servers, and the Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee run on the model that the operator configures: a vendor API, the
customer's cloud, or a local or internal server. Profiles use fixed model IDs,
private owner-scoped credential references, bounded calls and independent judge
configuration. Geologist remains Stand-alone Agent with Progressive Disclosure
(Skills); provider configuration adds no orchestration or approval authority.
Ownership, credential and cancellation failures are explicit errors. Optional
Geowiz annotation outages preserve the deterministic packet and mark it partial.
See [configuration and offline qualification](model-providers.md).

### Research employee source and review boundary

Research Analyst uses the exact plan, documents and policy of the operator, and documents that an agency
publishes in files of their own. The backend finds each quote, keeps the dates of publication, data and retrieval apart,
and lists missing, outdated and repeated documents. It never says that sources agree. The employee answers with exact
quotes, and its summary and interpretation stay marked as unverified. Installed qualification and the approval of an
enrolled research owner, or of a policy that the owner wrote, bind private recording to the exact current packet. This
publishes nothing and approves nobody's conclusion. See [how it is built](../agents/research-analyst/.agents-cli-spec.md).

### Infrastructure employee source and review boundary

Infrastructure Planner uses the exact plan, documents and policy of the operator, and pipelines that an agency
publishes in files of their own. The backend compares available capacity with peak demand for each stream and unit, checks
which declared map layers cover the site, adds quoted costs and lists requirements and conflicts. It converts nothing, and
rated capacity never replaces available capacity. The employee answers with exact quotes, and its summary stays marked as
unverified. Installed qualification and the approval of an enrolled planning owner, or of a policy that the owner wrote,
bind private recording to the exact current packet. This approves no route, construction, purchase, right of way, permit or
legal question. See [how it is built](../agents/infrastructure-planner/.agents-cli-spec.md).

### Investment employee source and review boundary

Investment Chair uses the exact plan, documents and policy of the operator, and lease bids that an agency
publishes in files of their own. The backend checks that each specialist's work, review request and decision belong
together, compares metrics, price, costs and exposure with the mandate, and converts nothing. A dissent always stays. The
employee answers with exact quotes, and its summary stays marked as unverified. Installed qualification and the approval
of an enrolled investment owner, or of a policy that the owner wrote, bind private recording to the exact current packet.
This commits no capital, makes no offer, certifies no reserves and discloses nothing. See [how it is built](../agents/investment-chair/.agents-cli-spec.md).
