# Shale Yeah Topology

For the proposed per-agent and end-to-end information flows, see the
[workflow diagram set](proposed-topology.md). The proposal labels planned
coordination separately from current implementation.

This document describes the target topology and unit boundaries. The accepted
decision is [ADR 0001](adr/0001-durable-employee-contracts.md); current implementation
and gaps are described in [ARCHITECTURE.md](ARCHITECTURE.md).

## What This Project Is

Shale Yeah is a monorepo that contains many independently buildable project units:

- 14 specialist agents
- 14 matching MCP servers or service backends where applicable
- an optional orchestrator
- shared contract packages and runtime helpers

Agents augment human employees with specific responsibilities. Each owns its
working context, configurable job evaluations and human review. Roman names are
display identities; role/capability identifiers stay explicit.

The current [HTTP access adapter](../sdk/docs/http-access.md) implements explicit
local/remote ingress identity, scopes and safe audit beneath the independent tool units. It keeps no
sessions. It does not replace source rights, employee context
or exact-revision review. Framework/client/provider/hosting adapters remain
replaceable and must preserve those boundaries.

The monorepo is a workspace, not the architecture itself. Each unit must remain independently useful, independently runnable, and independently extractable into its own repository without breaking the rest of the system.

## Core Principles

1. Each agent is a standalone project unit.
2. Each MCP server is a standalone project unit.
3. The orchestrator is optional, not mandatory.
4. ADK is the primary agent development surface.
5. Runtime deployment is portable: local, container, VM, Fly.io, Cloud Run, GKE, Agent Runtime, or similar.
6. Shared code exists as contracts, not hidden coupling.
7. Refactors should delete displaced code rather than leave old and new paths intertwined.
8. Specs come before implementation.
9. HITL, evals, memory, security, and observability are first-class architecture concerns.

## Topology

```mermaid
flowchart TB
  User[Operator / Team / Organization]

  subgraph Repo[Monorepo Workspace]
    Docs[Docs / README / Issue Specs]
    Shared[Business Contracts\njob, task, evidence, context, review, eval]
    ADK[ADK Authoring Layer]
  end

  subgraph Units[Independent Project Units]
    A1[Geologist Agent]
    M1[Geowiz MCP]
    A2[Economist Agent]
    M2[Econobot MCP]
    A3[Reservoir Engineer Agent]
    M3[Curve-smith MCP]
    A4[Risk Analyst Agent]
    M4[Risk-analysis MCP]
    A5[Legal Analyst Agent]
    M5[Legal MCP]
    A6[Market Analyst Agent]
    M6[Market MCP]
    A7[Title Analyst Agent]
    M7[Title MCP]
    A8[Development Planner Agent]
    M8[Development MCP]
    A9[Drilling Engineer Agent]
    M9[Drilling MCP]
    A10[Research Analyst Agent]
    M10[Research MCP]
    A11[Reporter Agent]
    M11[Reporter MCP]
    A12[Quality Assurance Agent]
    M12[QA MCP]
    A13[Infrastructure Planner Agent]
    M13[Infrastructure MCP]
    A14[Investment Chair Agent]
    M14[Decision MCP]
  end

  subgraph Control[Optional Control Plane]
    Orchestrator[Optional Orchestrator]
    Registry[Discovery / Registry]
    Router[Task Routing / Handoff]
    Learner[Learning Loop / Memory Promotion]
  end

  subgraph Trust[Trust Layer]
    Auth[Auth / Consent / Scopes]
    Audit[Audit Log / Export]
    Redact[Secret Redaction]
  end

  subgraph Platform[Platform Services]
    Memory[Scoped Context Storage / Optional Vector Retrieval]
    Obs[Structured Logs / Traces / SIEM Export]
    Config[Per-unit Config Profiles / BYO Providers]
    Evals[Per-employee Evals / Guardrails]
  end

  User --> A1
  User --> A2
  User --> Orchestrator

  ADK --> A1
  ADK --> A2
  ADK --> A3

  A1 <--> M1
  A2 <--> M2
  A3 <--> M3
  A4 <--> M4
  A5 <--> M5
  A6 <--> M6
  A7 <--> M7
  A8 <--> M8
  A9 <--> M9
  A10 <--> M10
  A11 <--> M11
  A12 <--> M12
  A13 <--> M13
  A14 <--> M14

  Orchestrator --> Registry
  Orchestrator --> Router
  Orchestrator --> Learner

  A1 --> Auth
  A2 --> Auth
  A3 --> Auth
  A4 --> Auth
  A5 --> Auth
  A6 --> Auth
  A7 --> Auth
  A8 --> Auth
  A9 --> Auth
  A10 --> Auth
  A11 --> Auth
  A12 --> Auth
  A13 --> Auth
  A14 --> Auth

  A1 --> Audit
  A2 --> Audit
  A3 --> Audit
  A4 --> Audit
  A5 --> Audit
  A6 --> Audit
  A7 --> Audit
  A8 --> Audit
  A9 --> Audit
  A10 --> Audit
  A11 --> Audit
  A12 --> Audit
  A13 --> Audit
  A14 --> Audit

  A1 --> Redact
  A2 --> Redact
  A3 --> Redact
  A4 --> Redact
  A5 --> Redact
  A6 --> Redact
  A7 --> Redact
  A8 --> Redact
  A9 --> Redact
  A10 --> Redact
  A11 --> Redact
  A12 --> Redact
  A13 --> Redact
  A14 --> Redact

  A1 --> Memory
  A2 --> Memory
  A3 --> Memory
  A4 --> Memory
  A5 --> Memory
  A6 --> Memory
  A7 --> Memory
  A8 --> Memory
  A9 --> Memory
  A10 --> Memory
  A11 --> Memory
  A12 --> Memory
  A13 --> Memory
  A14 --> Memory

  A1 --> Obs
  A2 --> Obs
  A3 --> Obs
  A4 --> Obs
  A5 --> Obs
  A6 --> Obs
  A7 --> Obs
  A8 --> Obs
  A9 --> Obs
  A10 --> Obs
  A11 --> Obs
  A12 --> Obs
  A13 --> Obs
  A14 --> Obs

  Config --> A1
  Config --> A2
  Config --> A3
  Config --> A4
  Config --> A5
  Config --> A6
  Config --> A7
  Config --> A8
  Config --> A9
  Config --> A10
  Config --> A11
  Config --> A12
  Config --> A13
  Config --> A14

  Evals --> A1
  Evals --> A2
  Evals --> A3
  Evals --> A4
  Evals --> A5
  Evals --> A6
  Evals --> A7
  Evals --> A8
  Evals --> A9
  Evals --> A10
  Evals --> A11
  Evals --> A12
  Evals --> A13
  Evals --> A14
```

## Operating Modes

Each role selects one primary mode using the
[ADR decision matrix](adr/0001-durable-employee-contracts.md#operating-mode-selection).
Standalone plus skills is the specialist default. Hierarchy needs distinct
delegated responsibilities and authority. Explicit graphs control business
transitions and human review; their framework types remain adapter-local.
Ambient work requires event identity, deduplication and bounded authority.
Capability-first routing is a layer over the primary mode.

The shared services above describe contracts, not mandatory central infrastructure.
Context is scoped by customer, asset, task and employee; sharing needs access
checks and reviewed promotion. Work that a reviewer kept can reach an employee's later tasks
through its [memory](../sdk/employee/docs/MEMORY.md). [Scorecards](../evaluations/docs/scorecards.md) follow
each model and skill version on work that people reviewed. The learning loop turns repeated
corrections into [lessons](../sdk/employee/docs/LEARNING.md) that a reviewer approves. An owner's
policy may approve private, reversible work where it runs; binding actions always need a person
([ADR 0005](../contracts/docs/0005-owner-autonomy.md)). Vector retrieval and warehouses are optional.
Employee evaluations and trust checks work without a coordinator.

## What Must Stay Independent

Every unit should have its own:

- README
- build and test lifecycle
- run command
- deployment path
- spec/contract
- acceptance criteria
- docs for its own topology and usage

If any unit cannot be extracted into a separate repo without breaking the rest of the system, we have hidden coupling and the boundary is wrong.

## Shared Contracts

[ADR 0004](../contracts/docs/0004-composition-conformance.md) specifies replacement
employees, third-party tools, standalone units and optional coordination. MCP is
the tool interface; task/artifact/review adapters are a separate employee boundary.
The pinned MCP 2026-07-28 profiles were adopted in #722; A2A and other
protocol/platform variants remain optional and unqualified. Executed record cases
and future adapter scenarios are labeled separately so structural validation
cannot be mistaken for protected execution or professional job acceptance.

[ADR 0003](../contracts/docs/0003-authority-and-review.md) specifies trusted
identity/policy, local/remote modes, exact input/product/action human review,
protected backend enforcement, replay/audit failure, secrets and data-access
limits. Its executable examples exercise existing contract comparisons; runtime
enforcement remains in the entry, review, connector, context and events adapters.
An employee, external replacement or coordinator cannot grant itself authority.

[ADR 0002](../contracts/docs/0002-context-lifecycle.md) defines private context,
explicit reviewed knowledge sharing, revision/rights invalidation and bounded
retrieval for every role and compatible coordinator. Its reference records use
the same schema; trusted storage/access/compaction adapters must enforce the
policy rather than treating a framework session or retrieval index as authority.

The [Geologist reference adapter](../agents/geologist/docs/WORKING_CONTEXT.md)
implements a scoped local catalog and native ADK/SQLite sessions with current
source/review checks, transitive invalidation, reference-preserving compaction,
actual byte/token limits and scoped original-expiry export/deletion. Its default
CLI remains a development entrypoint. The [review adapter](../servers/geowiz/docs/HUMAN_REVIEW.md)
supplies a separate enrolled human boundary and transactional exact-revision
private save/resume. The full independent pair journey remains a separate
qualification gate. Other roles adopt
the same business ownership rules through their own qualified adapters.

The [reference packaging proof](reference-packages.md) builds source and installs
explicit helper archives/wheels outside the checkout. Required CI checks separate
employee/tool images with actor-specific mounts, native context restart, exact
qualified review/resume and source revocation. Image/architecture receipts limit
support; this introduces no orchestration or mandatory cloud deployment.

[`contracts/`](../contracts/README.md) implements the initial language-neutral
employee/task/work-product/context/review schemas. Python and TypeScript validate
the same cases against JSON Schema; TypeScript declarations are generated.
Its validators depend only on schema-validation libraries and do not import the
SDK or an agent runtime. Policy/authentication, storage and evaluation execution
remain separate consumers.

The separately selected [connector profile](../contracts/shaleyeah_contracts/schemas/data-connectors-0.1.0.schema.json)
keeps employee 0.1.0 unchanged. Its manifest, request, artifact and health records
compose the existing scope/evidence definitions. The independently installable
[`connectors/`](../connectors/README.md) adapter runtime enforces current source
grants, byte/revision/freshness/unit checks and audit outside prompts. Geowiz
measures private LAS snapshots, describes [other formats](../servers/geowiz/docs/FORMATS.md) and emits
canonical provenance. Transports, sign-in
providers and formats are separate, reviewed, installed plug-ins; no vendor API, cloud,
warehouse, coordinator or runtime plugin download is mandatory.

[`evaluations/`](../evaluations/README.md) adds a separately versioned JSON
scorecard schema, fixed installed metric registry and Python loader. It depends
on portable contracts and schema/canonicalization libraries, not ADK/providers,
MCP, warehouses or the coordinator. Geologist tunes its profile in JSON; trusted
host context and mandatory gates stay outside model prose. Its portable runner
grades frozen work and emits version/hash-bound reports. The Geologist-local ADK
adapter consumes native traces and privately configured qualitative judges.
Provider/framework imports stay in the agent package. Evaluations do not approve
employee actions. The [qualification verifier](../evaluations/docs/qualification.md)
recomputes frozen evidence against approved profiles/baselines and gates Geowiz
approval and continuation. CI/release share reference checks and record
fixture-only support; live/domain and fleet acceptance require separate evidence.

The separate [employee event profile](employee-events.md) supplies correlated,
redacted metadata without changing employee/source wire profiles. SDK exporters,
native Geologist callbacks and Geowiz dispatch hooks consume it. Event identity
and scope bind observations; trusted ingress/source policy and authenticated
review remain the authorities. Local JSONL is the reference export; optional
external sinks preserve the same semantics without becoming mandatory services.

Small shared business contracts define:

- schemas and types
- protocol-neutral employee/capability metadata
- auth and consent policy
- logging and audit format
- memory and learning contracts
- deployment and config conventions

Contract artifacts/bindings do not import ADK, provider, protocol, storage or cloud
SDKs. Parsers and adapter helpers may be installed, versioned packages with
explicit dependencies; they must not become hidden runtime coupling. The
current [Python MCP helper](../sdk/python/README.md) is installed by all fourteen employees
through a declared dependency. It has no ADK/domain or root source import;
role mappings remain employee-local.
The [ADR dependency matrix](adr/0001-durable-employee-contracts.md#package-dependency-direction)
defines permitted directions and extraction requirements.

Domain schemas, adapters, protocol profiles and evaluation configuration have
separate versions. Declare compatibility and migration/deprecation paths; pin
accepted dependencies and model/config/profile versions; rerun job, trust, context
and conformance regressions before promotion. Moving latest aliases are not
automatically accepted release changes.

## Build Order

The current build philosophy is:

1. Define the spec for the unit.
2. Decide the operating mode.
3. Decide the MCP boundary.
4. Decide the HITL, memory, eval, and security boundaries.
5. Implement by deleting displaced code.
6. Verify the unit in isolation.
7. Only then consider orchestration or cross-unit integration.

Deliver each issue through one PR into `develop`. Merge and verify that result before
starting an issue that depends on it. At most two issues are active at once. The shared
command and Git-hook contract is documented in [sdlc.md](sdlc.md); it applies to
Codex, Antigravity and Claude Code.

The finite MVP delivery order, role coverage and release acceptance gates live
in [mvp-release-plan.md](mvp-release-plan.md). Architecture and research issues
refine that ledger through their own PRs; it does not certify untested behavior.

The [legacy migration ledger](legacy-migration-ledger.md) maps current callers,
retained behavior, temporary adapters and deletion owners. Each replacement PR
removed its displaced paths and commands, and #692 checked the shared cleanup.

The [deployment support matrix](deployment-support.md) separates current local
checks from planned isolated packages/containers and untested optional hosts.
Portable hosting is a target boundary. A target is described as verified only with
actual receipts.

## Current Interpretation

The working interpretation of the project is:

- one monorepo
- many independent projects
- portable runtime
- optional orchestration
- ADK for authoring agents
- MCP servers as independent tool backends
- a trust layer for security, observability, and governance
- learning through reviewed memory, not silent mutation

That is the topology this backlog should now support.

Chief of Staff is an optional bounded coordinator, initially for Geologist and
Research Analyst. The [charter from #675](chief-of-staff-role.md) keeps Investment
Chair distinct as an advisory investment specialist; the human owner retains
consequential decisions. #676 implements the pilot in `orchestrator/`, using
ADK/Python as the preferred adapter. Each specialist remains directly usable
with its own human owner and context; runtime qualification remains pending.

## Reference model bindings

The Geologist, the Reservoir Engineer and the Economist, with their servers, and the Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee run on the model that the operator configures: a vendor API, the
customer's cloud, or a local or internal server. Profiles use fixed model IDs,
private owner-scoped credential references, bounded calls and independent judge
configuration. Geologist remains Stand-alone Agent with Progressive Disclosure
(Skills); provider configuration adds no orchestration or approval authority.
Missing/unsupported configuration and synthesis failures are explicit errors.
See [configuration and offline qualification](model-providers.md).

All fourteen employee factories use installable `sdk/employee` helpers for
scoped state, providers/events, optional native ADK and protected continuation.
Role code owns persona and tool mappings; the helper imports no employee. The
TypeScript SDK review core accepts trusted role-owned source/action/schema
adapters. Reporter business artifacts stay separate from the LAS/CSV connector.

QA adoption selects an explicit JSON-source artifact profile 0.2.0 for normalized
operator exports. Existing LAS/CSV source and employee work/context profiles
remain 0.1.0. Scope, exact-byte evidence, current source rights and human review
retain their own boundaries; format metadata alone grants no access or parsing
capability. The Quality Assurance unit reads its rules, its policy and its data through the shared connector runtime
(#954), also as CSV tables. See [the role specification](../agents/quality-assurance/.agents-cli-spec.md) and
[input contract](../servers/qa-server/docs/INPUTS.md).

Economist uses the existing CSV source profile for explicit operator net cash
flows and all supporting financial basis inputs. The tool retains the qualified
periodic calculator; native employee context, actual-output grading and exact
human scenario review reuse installed helpers. Private checkpoint lineage allows
review completion without reactivating retired context. Independent employee/tool
containers and archives use declared dependencies; fixture qualification does not
certify forecasts, live feeds, fiscal models or capital decisions.

Reservoir Engineer uses the existing JSON source profile 0.2.0 for three exact
operator exports: production history, operating basis and forecast assumptions.
Curve-smith reuses its qualified finite Arps/type-curve kernels, separates fit
and holdout observations, and preserves unavailable uncertainty. Its native
employee uses installed context/provider/client/review helpers; the executing
backend binds current sources, actual-output qualification and human approval
before a private save. Independent packages and required container qualification
retain their own receipts. Synthetic numerical conformance does not establish
field accuracy, reserves classification or professional acceptance.

Risk Analyst uses the same JSON source profile for exact register, operator-policy
and complete joint-scenario exports, and CSV tables of past events as evidence. It retains private context through installed
helpers; Risk Analysis owns assumed-loss/dependence calculations, severe-risk
coverage and the exact review, by the risk owner or a policy that the owner wrote. Six mandatory Risk metrics grade the actual
returned work, and installed qualification is required before private recording.
The initial deterministic method needs no seed and grants no field probability,
financial NPV/IRR, compliance or capital authority. Source/package/container
receipts and named human acceptance remain distinct evidence.

Legal Analyst uses JSON source profile 0.2.0 for exact matter/questions, versioned
document provisions and a scope/checklist with declared conflicts. Federal regulations
can come in a file of their own. The native
employee proposes cited issues; Legal computes exact UTF-8 citations, validates
declared jurisdiction/territory/activity/effective dates and coverage, and binds
the approval, by the legal reviewer or a policy that the owner wrote, to the current sources, work, context and qualification. Seven
mandatory Legal metrics grade actual output. Source metadata and reviewer
enrollment are operator-attested; citation identity is not legal entailment or
license verification. Private recording grants no legal clearance, signature,
filing, waiver, settlement or capital authority. Source/archive/container receipts
and named human professional acceptance remain separate evidence.

Market Analyst uses JSON source profile 0.2.0 for an exact mandate, dated price series and
operator assumptions. Series that EIA publishes can come in files of their own. The native
employee writes an interpretation; Market aligns periods, converts gas with an applicable heat
content, compares with the benchmark and a published regional average, and binds the approval, by
the commercial owner or a policy that the owner wrote, to the current sources, work, context and
qualification. Seven mandatory Market metrics grade actual output with their own arithmetic.
Future prices stay operator assumptions. Private recording grants no trading, contract, bid or
capital authority.

Drilling Engineer uses the exact design, documents and policy
of the operator, and wells that an agency publishes in files of their own. It explains depths, quoted costs, days, hazards
and offsets. The backend keeps measured and true vertical depth, units and datums apart, does all arithmetic, finds every
quote, and leaves a missing value missing. Installed qualification and the approval of an enrolled drilling engineer, or
of a policy that the owner wrote, bind private recording to the exact current packet. This approves no design, spud,
field work, well control, safety or capital.

Development Planner uses the exact plan, documents and policy of
the operator, and permit dates that an agency publishes in files of their own. The backend schedules the supplied options
in the operator's order of priority, keeps infeasible ones with their reason, adds quoted costs exactly, and compares only
what was reported. Installed qualification and the approval of an enrolled asset owner, or of a policy that the owner
wrote, bind private recording to the exact current packet. This adopts no plan and approves no funding, vendor or field work.

### Research employee source and review boundary

Research Analyst uses the exact plan, documents and policy of the operator, and documents that an agency
publishes in files of their own. The backend finds each quote, keeps the dates of publication, data and retrieval apart,
and lists missing, outdated and repeated documents. It never says that sources agree. The employee answers with exact
quotes, and its summary and interpretation stay marked as unverified. Installed qualification and the approval of an
enrolled research owner, or of a policy that the owner wrote, bind private recording to the exact current packet. This
publishes nothing and approves nobody's conclusion. See [the role specification](../agents/research-analyst/.agents-cli-spec.md) and [input contract](../servers/research/docs/INPUTS.md).

### Infrastructure employee source and review boundary

Infrastructure Planner uses the exact plan, documents and policy of the operator, and pipelines that an agency
publishes in files of their own. The backend compares available capacity with peak demand for each stream and unit, checks
which declared map layers cover the site, adds quoted costs and lists requirements and conflicts. It converts nothing, and
rated capacity never replaces available capacity. The employee answers with exact quotes, and its summary stays marked as
unverified. Installed qualification and the approval of an enrolled planning owner, or of a policy that the owner wrote,
bind private recording to the exact current packet. This approves no route, construction, purchase, right of way, permit or
legal question. See [the role specification](../agents/infrastructure-planner/.agents-cli-spec.md) and [input contract](../servers/infrastructure/docs/INPUTS.md).

### Investment employee source and review boundary

Investment Chair uses the exact plan, documents and policy of the operator, and lease bids that an agency
publishes in files of their own. The backend checks that each specialist's work, review request and decision belong
together, compares metrics, price, costs and exposure with the mandate, and converts nothing. A dissent always stays. The
employee answers with exact quotes, and its summary stays marked as unverified. Installed qualification and the approval
of an enrolled investment owner, or of a policy that the owner wrote, bind private recording to the exact current packet.
This commits no capital, makes no offer, certifies no reserves and discloses nothing. See [the role specification](../agents/investment-chair/.agents-cli-spec.md) and [input contract](../servers/decision/docs/INPUTS.md).
