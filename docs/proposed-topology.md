# Proposed fleet topology and information flow

Status: **design proposal for review**. This page and the fourteen linked
specialist pages describe the intended flow, data and decision boundaries. They
add documentation, not agents, judge services, transports or approval authority.
The accepted [target topology](topology.md), [current architecture](ARCHITECTURE.md),
[Chief of Staff charter](chief-of-staff-role.md) and
[contract decisions](../contracts/README.md) remain the architecture contracts.

## Read the diagrams

- **HITL** means human in the loop: a named enrolled person reviews the exact
  revision and action through a separate authenticated interface.
- **Judge** means the party or check assessing a claim. Deterministic checks
  compare facts and arithmetic; domain professionals judge meaning and materiality;
  an optional independent model judge can grade an approved qualitative rubric.
- **Eval placement** marks where evaluation belongs. A diagram note is not an
  evaluator tool call. Mandatory failures cannot be averaged away, and a required
  judge that is unavailable leaves the check nonpassing.
- **Reviewed** means the exact product/action has the relevant review evidence.
  It grants neither cross-employee access nor authority for a different action.

All specialist agents currently select **Stand-alone Agent with Progressive
Disclosure (Skills)**. Each can run directly with its own host, context and
paired MCP backend. Their protected private-record workflows have backend-enforced
human review. The `orchestrator/` package is currently a version-only stub. The
first planned coordinator workflow is Geologist + Research Analyst (#676);
all-fleet coordination is a later proposal (#827). A2A, registry/hosting,
production scorecards, shared memory, learning and autonomy are separately scoped
roadmap work, not capabilities conferred by these diagrams.

## Behavioral end goal: an agent-powered organization

The target is an **agent-powered organization**: independent employees with
role ownership, working context, conversational access, bounded autonomy and
human accountability. The Chief of Staff coordinates this organization and
helps its owner understand and direct the work.

Every specialist must support **solo conversational work and solo bounded
autonomous runs**. A user can talk directly with the employee, ask clarifications,
change an input and follow up. An opted-in trigger can also start the same
employee without a person prompting each step. In both cases the agent reasons,
chooses tools, observes results and decides its next permitted step. The harness
supplies trusted task/session/context, model and skill configuration, tools,
finite budgets, checkpoints, evals, signals and execution authority. A fixed
calculator pipeline or a review-state adapter alone is not the intended employee.

**Chief of Staff is the primary entry point for the organization.** The owner
speaks to it; it delegates to custom domain employees and returns their results,
signals and review needs into that conversation. Direct specialist conversation
is a standalone path rather than the default organizational routing.

The **Chief of Staff is conversational and signal-reactive**. It can answer the
owner's questions and accept direction while independently initiated employee
runs are in progress. It also consumes permitted run signals, explains blockers,
coordinates eligible follow-up and routes exact HITL. It does not have to have
created a run in order to respond to it. A standalone specialist continues to
work and notify its owner when no Chief of Staff is configured.

Conversational/autonomous activation and approval authority are different
choices. Human review is the delivered default. Future #831 can permit a scoped
owner-authored policy on configured actions, with conditions, kill switches and
an audited exact decision. Autonomous activation never creates approval. The
binding-action floor remains an explicit policy/ADR decision.

| Layer | Proposed behavior | Current evidence / remaining ownership |
| --- | --- | --- |
| Specialist agent | Native model/tool reasoning, clarification and bounded continuation for its role | `agents/*/app/agent.py`; native ADK specialists exist |
| Employee harness | Same scoped runtime behind conversational turns and autonomous runs, with serialized mutations and durable status | `sdk/employee/shaleyeah_employee/native.py` exists; conversational service and continuity qualification in #821 and role hardening |
| Autonomous activation | Opted-in schedule/source/assignment trigger, deduplication, finite work and direct owner notification | Proposed #828; not delivered by CLI or event logging |
| Run signals | Correlated lifecycle/work/eval/review/blocker refs, redacted delivery, replay and restart recovery | Metadata in `docs/employee-events.md`; durable routing/subscriptions require #827/#828 integration |
| Chief of Staff | Owner conversation plus reactions to independent employee runs, scoped follow-up and HITL routing | Current coordinator is a stub; #676 pilot, then #827 consumer and #828 live integration |
| Human/control surface | One visible review/status projection; exact decisions route to employee backends | #821 direct employee clients; #832 owner view; no conversational yes becomes authority |

These requirements clarify the target rather than asserting that host, scheduler
or reactive coordinator is already implemented. Each role page expands both
entry paths and the same model/tool loop.

## Proposed topology

```mermaid
flowchart TB
    Owner["Human owner and domain reviewers"]
    Clients["Organization chat client: primary entry conversation"]
    Triggers["Opted-in autonomous activation adapters"]
    Signals["Scoped run signals and authoritative status projection"]
    COS["Chief of Staff: primary organizational entry, delegate and react"]
    Registry["Capability registry and qualified task adapters"]
    State["Durable scoped task, dependency and review refs"]
    subgraph Specialists["Independent ADK specialists and paired MCP backends"]
        G["Geologist"] <--> GM["Geowiz MCP"]
        RE["Reservoir Engineer"] <--> REM["Curve-smith MCP"]
        E["Economist"] <--> EM["Econobot MCP"]
        R["Risk Analyst"] <--> RM["Risk Analysis MCP"]
        T["Title Analyst"] <--> TM["Title MCP"]
        L["Legal Analyst"] <--> LM["Legal MCP"]
        M["Market Analyst"] <--> MM["Market MCP"]
        D["Drilling Engineer"] <--> DM["Drilling MCP"]
        DP["Development Planner"] <--> DPM["Development MCP"]
        IP["Infrastructure Planner"] <--> IPM["Infrastructure MCP"]
        RS["Research Analyst"] <--> RSM["Research MCP"]
        QA["Quality Assurance"] <--> QAM["QA MCP"]
        RP["Reporter"] <--> RPM["Reporter MCP"]
        IC["Investment Chair"] <--> ICM["Decision MCP"]
    end
    Boundary["Per-unit trust and data boundary: current rights, exact sources, review, qualification and audit"]
    Data["Authorized operator exports or qualified source connectors"]
    Context["Employee-private context and explicitly reviewed shared refs"]
    Tools["Per-employee qualified additional MCP bindings and guarded clients"]
    Eval["Eval placements: intake, returned work, handoff, action and offline regression"]
    Owner -->|Question, limits and permitted sources| Clients
    Clients -.->|Standalone specialist access remains available| Specialists
    Triggers -->|Authorized deduplicated standalone run| Specialists
    Specialists -->|Progress, gaps, review needed, outcome and current refs| Signals
    Signals -->|Direct owner notifications| Clients
    Signals -->|Permitted subscriptions, even for runs COS did not start| COS
    COS <-->|Owner questions, evidence-linked status and HITL requests| Clients
    Clients -->|Primary organizational goal, question and follow-up| COS
    COS <--> Registry
    COS <--> State
    COS -->|Independent child assignments and allowed artifact refs| Specialists
    Specialists <-->|Scoped refs, not merged private chats| Context
    Tools <-->|Selected namespaced tools and permitted observations| Specialists
    COS <-->|Its own separately permitted additional tools| Tools
    Specialists --> Boundary
    Boundary <-->|Only installed, authorized source adapters| Data
    Owner <-->|Separate exact-revision HITL interface| Boundary
    Eval -.->|Required evidence and checks, no action authority| Boundary
```

MCP is the tool boundary between an employee and a backend. Employee-to-employee
assignments use a separately qualified task/artifact adapter; they are not direct
imports of another agent's code. The trust box is a responsibility in every unit,
not a mandatory central service. Connector adoption varies by backend: operator
exports and authorized normalization remain explicit where a live connector is
not qualified. Credentials stay with the executing host/backend.

## Additional MCP tools per employee

The owner may already have MCP servers. The proposed harness must let each domain
employee and Chief of Staff attach multiple qualified servers, select permitted
tools and change compatible bindings through configuration. The default paired
backend remains available. Compatible replacement support is already present;
additive per-employee tool configuration is a confirmed gap. See the
[attachment mechanism, diagrams and milestone issue map](proposed-mcp-tools.md).

Employee discovery (#830), data connectors (#817), employee MCP access (#821) and
an employee's additional MCP tool bindings are separate boundaries. A discovered
tool does not acquire source rights, domain qualification or approval authority.

## Specialist map

Each page below has a role-specific topology, sequence, state diagram, data
handoff table, HITL owner, judge responsibilities and eval placements.

| Agent / workflow | Paired MCP | Main work product | Required domain judge |
| --- | --- | --- | --- |
| [Geologist](../agents/geologist/docs/PROPOSED_WORKFLOW.md) | Geowiz | Log/formation finding, source quality and limits | Geologist or petrophysicist |
| [Reservoir Engineer](../agents/reservoir-engineer/docs/PROPOSED_WORKFLOW.md) | Curve-smith | Forecast alternatives and fit/holdout diagnostics | Reservoir engineer |
| [Economist](../agents/economist/docs/PROPOSED_WORKFLOW.md) | Econobot | Explicit cash-flow scenario metrics and basis | Economist or financial reviewer |
| [Risk Analyst](../agents/risk-analyst/docs/PROPOSED_WORKFLOW.md) | Risk Analysis | Assumed downside, coverage and policy blockers | Risk owner |
| [Title Analyst](../agents/title-analyst/docs/PROPOSED_WORKFLOW.md) | Title | Instrument-cited holdings, burdens and exceptions | Land/title reviewer, counsel for opinions |
| [Legal Analyst](../agents/legal-analyst/docs/PROPOSED_WORKFLOW.md) | Legal | Cited requirements, applicability and exceptions | Counsel |
| [Market Analyst](../agents/market-analyst/docs/PROPOSED_WORKFLOW.md) | Market | Dated observed basis and explicit price scenarios | Commercial owner |
| [Drilling Engineer](../agents/drilling-engineer/docs/PROPOSED_WORKFLOW.md) | Drilling | Supplied design, quote, phase and hazard packet | Drilling engineer |
| [Development Planner](../agents/development-planner/docs/PROPOSED_WORKFLOW.md) | Development | Bounded resource/calendar options and progress | Asset owner or planner |
| [Infrastructure Planner](../agents/infrastructure-planner/docs/PROPOSED_WORKFLOW.md) | Infrastructure | Capacity, map coverage, cost and requirement alternatives | Infrastructure engineer |
| [Research Analyst](../agents/research-analyst/docs/PROPOSED_WORKFLOW.md) | Research | Attributed excerpts, coverage and disagreements | Research lead and receiving specialist |
| [Quality Assurance](../agents/quality-assurance/docs/PROPOSED_WORKFLOW.md) | QA | Immutable observed checks and separate disposition | QA/data owner and producing owner |
| [Reporter](../agents/reporter-agent/docs/PROPOSED_WORKFLOW.md) | Reporter | Faithful audience-specific private report | Report owner |
| [Investment Chair](../agents/investment-chair/docs/PROPOSED_WORKFLOW.md) | Decision | Advisory synthesis, mandate comparisons and dissent | Investment owner or committee |

## Proposed sequence across independent units

This is the organizational handoff pattern through Chief of Staff; it does not
claim that the fleet already runs. The next assignment depends on the question.
Standalone specialist use can finish directly for its owner. The coordinator is
technically optional for an independent unit, while it is the primary entry point
for the organization experience.

```mermaid
sequenceDiagram
    autonumber
    actor O as Human owner
    participant C as Chief of Staff organizational entry
    participant A as Assigned specialist
    participant M as Specialist MCP backend
    actor H as Enrolled domain reviewer
    participant B as Next permitted specialist
    O->>C: Conversational goal or previously authorized autonomous activation
    Note over C,A: Eval placement: route correctness, context sufficiency and source rights
    C->>A: Task assignment and bounded context manifest
    loop Native agent reason, act and observe within harness limits
        A->>A: Select next permitted tool or ask a targeted clarification
        A->>M: Exact source reads and bounded analysis
        M-->>A: Observations, evidence or explicit failure
    end
    M-->>A: Canonical work, evidence, assumptions and blockers
    Note over A,M: Eval placement: actual returned output versus independent references
    Note over A,H: Judge needed: domain relevance and interpretation, optional independent qualitative judge
    alt Missing required evidence, check or judge
        A-->>C: Blocked or deferred with affected refs and reason
        C-->>O: Targeted correction or reviewer action
    else Required checks satisfied
        A->>M: Prepare exact work and action review
        M-->>H: Exact sources, product, context and qualification
        H->>M: HITL decision for the exact revision
        alt Approved and current
            Note over M: Eval placement: execute-boundary authority and qualification recheck
            M-->>C: Private receipt, work, eval and review refs
            C->>C: Reauthorize recipient and check prerequisite reviews
            C->>B: New bounded assignment with permitted reviewed artifact refs
            Note over C,B: Eval placement: handoff scope, revisions, units, assumptions and preserved dissent
        else Rejected, changes requested or stale
            M-->>C: Protected action blocked, correction or fresh review needed
            C-->>O: Affected dependency and required next action
        end
    end
```

## Proposed state and data flow

These are design-stage names for the overall workflow. Child assignments retain
the exact contract states `assigned`, `running`, `awaiting_review`, `blocked`,
`completed`, `failed`, `cancelled`. A completed child still needs its current
product/review checked for the particular downstream use.

```mermaid
stateDiagram-v2
    [*] --> Intake
    state "Owner question, scope and source refs" as Intake
    state "P1 route and permitted-input checks" as Plan
    state "Selected specialist and its MCP backend" as Work
    state "P2 actual-output checks and P3 domain judgment" as Check
    state "HITL exact specialist revision and action" as Review
    state "P4 protected action and recipient reauthorization" as Handoff
    state "Next specialist receives new scoped assignment" as Next
    state "Owner receives reviewed work and pending decisions" as Finish
    Intake --> Plan: Task identity, reviewers, policies and limits
    Plan --> Work: Bounded input and context refs
    Work --> Check: Product, evidence, assumptions, uncertainty and blockers
    Check --> Review: Required checks satisfied, eval refs attached
    Review --> Handoff: Separately authenticated approval
    Handoff --> Next: Current permitted product and review refs
    Next --> Work: New assignment and dependency revision
    Handoff --> Finish: No further required work
    Plan --> Blocked: Missing capability or input rights
    Check --> Blocked: Required check or judge nonpassing
    Review --> Blocked: Rejected or changes requested
    Handoff --> Blocked: Revoked source or stale approval
    Blocked --> Plan: Corrected revision and fresh authority
    Work --> Failed: Permanent error or bounded retry exhausted
    Work --> Cancelled: Authorized cancellation
    Review --> Cancelled: Owner cancels pending review
    Finish --> [*]
    Failed --> [*]
    Cancelled --> [*]
```

## Information carried between states

| Record or reference | What crosses the boundary | What remains private or separately enforced |
| --- | --- | --- |
| `task-assignment` | ID/revision, customer/asset/task/employee scope, outcome, required capabilities, permitted inputs, constraints, status and returned work/review refs | Natural-language constraints do not enforce authority; host supplies policy and finite budgets |
| Source artifact / evidence | Exact identity/hash/revision, source rights, original as-of/publication/retrieval dates, units, literal citations and permitted bounded content | Credentials, arbitrary file access and another employee's private sources |
| `context-manifest` | Selected evidence, working artifact refs, explicitly reviewed shared knowledge, context policy, retention/budget and blockers | Full private chats, approval grants and unrestricted employee memory |
| `work-product` | Exact artifact, task revision, inputs/evidence, findings, assumptions, uncertainty, blockers and review status/decision refs | A model cannot rewrite source facts or award itself professional approval |
| Evaluation report reference | Profile/dataset/evaluator/judge/model versions, case results, exact product/source/trace bindings and nonpassing reasons | Evaluation reports use their own versioned schema; do not invent an employee 0.1.0 record kind or field |
| `review-request` and `review-decision` | Exact request/product/task revision, requested decision, reviewer policy, authenticated decision provenance and audit ref | Action grants remain outside model context and are rechecked where the action executes |
| Proposed supervisor state | Dependency/attempt/idempotency refs, finite budget/deadline, cancellation, unresolved decisions and affected revisions | Proposed coordinator artifact, not a new employee-schema record or deployed durable store |

Descriptions are logical payloads and references to separately versioned records.
Do not flatten every row into one unversioned packet. An authorized normalization
step may be needed before a reviewed forecast, price or cost becomes a downstream
role's explicit input export; arithmetic, units, period basis and source lineage
must survive that step.

## Where judges and evals belong

| Boundary | Evaluation placement | Judge and escalation |
| --- | --- | --- |
| Before dispatch / retrieval | Capability, source rights, identity, context sufficiency and budget checks | Trusted deterministic host/backend; missing inputs block dispatch |
| After backend analysis and final employee output | Independent domain arithmetic, evidence/coverage, unit/date consistency and faithful actual response | Installed deterministic role gates; optional model judge cannot waive a failed hard check |
| Before domain review | Interpretation, relevance, assumptions and material uncertainty | Named domain reviewer; optional separate model judge assists an approved rubric |
| Before downstream dispatch | Current product/review/source revisions, recipient rights, dependency eligibility and retained dissent | Deterministic coordinator/host plus receiving specialist; no confidence vote on conflicting facts |
| Before private recording / report release | Exact current human approval, action binding, qualification, audit and idempotency | Executing backend; a conversational yes is not an execution grant |
| Before final owner handoff | All plan-required products, evals and reviews present; explicit unresolved decisions | Chief of Staff checks completion; Investment Chair advises; owner decides consequences |
| Outside runtime: release and reviewed learning | Frozen control/edge/authority/recovery cases and comparison against approved versions | Deterministic checks, domain labels and configured independent qualitative judge; a human approves any promotion |

QA is an independent specialist that produces defect evidence. It complements
per-agent evals; it cannot waive mandatory qualification, rewrite observed FAIL /
UNTESTED / ERROR results or stand in for another role's professional review.
Production scorecards should use actual reviewed work and measured human effort.
A passing fixture or fast response alone does not demonstrate professional value.

For the two-role pilot, future all-role dependencies, revision/restart paths and
final owner review, continue to the [orchestration proposal](../orchestrator/docs/PROPOSED_WORKFLOW.md).

## Behavioral ticket review

The existing backlog covers important parts of this end goal. Its principal gap
is that autonomous employees currently notify the **owner**, while the Chief of
Staff ticket chiefly describes work **it dispatches**. Neither establishes the
whole conversational specialist → autonomous run → Chief of Staff reaction →
HITL → current-authority continuation loop. The following additions belong in
existing tickets, preserving their delivery order and implementation boundaries.

| Ticket | Existing coverage verified in issue body | Missing behavioral acceptance to add |
| --- | --- | --- |
| #676 bounded pilot | Two-worker diligence, exact reviews, corrected-input path and external substitution | Primary conversational Chief of Staff entry and multi-turn clarification/status/follow-up through the same pilot harness; preserve two-role scope and defer scheduled fleet triggers |
| #821 employee host | Own model behind employee MCP/SSE; bounded multi-turn context, streaming, cancellation, restart and structured reviews | Same specialist/harness across chat and autonomous activation; inspect a running task conversationally; serialize corrections/turn mutations; no CLI-only or tool-only substitute |
| #827 Chief of Staff | Conversational deal question, top-down plan/delegation, dependency/review tracking and durable recovery | Primary organizational entry with domain delegation; owner follow-up conversation while runs continue; consume signals from independent runs not created by coordinator; route HITL and correlate exact follow-up; dedup/restart and current-state reconciliation |
| #828 autonomous work | Opt-in schedule/source triggers, dedup/retry/dead-letter, owner notification and authority limits | Emit required run/blocker/review/outcome signals to authorized Chief of Staff subscription as well as direct owner; maintain solo operation if coordinator is absent; no replay-induced duplicate work |
| #832 owner surface | Aggregated approvals, status, autonomy controls, chat-client access and backend authority | Same current signal/review state in direct client and Chief of Staff conversation; distinguish notification seen, conversational acknowledgment and actual review decision; stale/denied backend status stays visible |
| #834 production scorecards | Reviewed work, configured metrics, sampled judge and insufficient evidence | Attribute conversational versus autonomous runs and reactive handoffs; measure clarification/HITL/recovery burden without treating unreviewed work or missing signals as success |

#827 can qualify the reactive consumer against fixtures before #828 supplies a
live trigger integration. #828 then proves the complete opted-in run-to-reaction
loop; this avoids a circular dependency or prematurely making autonomous work
mandatory for every role. Each employee's hardening adopts the shared host and
must demonstrate standalone conversational behavior; opted-in autonomy is tested
when enabled. The documentation PR records any issue updates and their links.

## Proposed reactive signal sequence

```mermaid
sequenceDiagram
    autonumber
    participant T as Opted-in trigger adapter
    participant H as Specialist harness and native agent
    participant S as Signal delivery and current-state adapter
    participant C as Conversational Chief of Staff
    actor O as Owner or enrolled domain reviewer
    T->>H: Authorized deduplicated autonomous run, exact scope and limits
    H->>H: Native reasoning, tools and bounded checkpoints
    H-->>S: Run progress, work or review-needed signal with current refs
    S-->>O: Direct owner delivery works without Chief of Staff
    opt Chief of Staff subscription is configured and authorized
        S-->>C: Correlated signal, permitted refs and proposed next action
        C->>S: Re-read current task, work, eval and review state
        Note over S,C: Eval placement: origin, scope, revision, ordering, dedup and truthful status
        C-->>O: Conversational explanation and exact HITL request
        O->>C: Ask a question, request a correction or choose an allowed next step
        C-->>O: Evidence-linked answer or link to authenticated review interface
        O->>H: Separate authenticated exact-revision review decision
        H-->>S: Verified review state and qualified continuation or blocker
        S-->>C: Current result, authority provenance and outcome refs
        C-->>O: What resumed, what remains blocked and decisions still owned by human
    end
```
