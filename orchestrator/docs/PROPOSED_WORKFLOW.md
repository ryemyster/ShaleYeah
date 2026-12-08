# Proposed end-to-end orchestration workflow

Status: **design proposal**. The current [orchestrator](../README.md) is a
version-only stub. This page specifies the proposed topology, sequences, states,
information handoffs, human review, judge responsibilities and eval placements.
It does not implement coordination or claim that all fourteen employees have
live-source or professional acceptance. See the [fleet map](../../docs/proposed-topology.md),
[Chief of Staff charter](../../docs/chief-of-staff-role.md),
[target topology](../../docs/topology.md) and
[current architecture](../../docs/ARCHITECTURE.md).

The first implementation remains the bounded **Geologist + Research Analyst**
pilot (#676). The full-fleet design belongs to later work (#827) after the
standalone roles and task adapters qualify. The case below deliberately selects
all fourteen specialists to make the complete handoff visible. A real plan names
its required roles and reviewers; it need not invoke every role on every request.

## Chief of Staff is the organization's entry point

The owner talks to **Chief of Staff first** for organizational work. It reasons
about the question, delegates to the appropriate custom domain employees, tracks
their work and brings results, signals and HITL back into the same conversation.
This is the maintainer's intended Grok Bot-like interaction, implemented through
independent agents and domain-specific harness/tool boundaries. It is a product
interaction goal, not a claim of compatibility with another product.

Specialists remain directly usable and independently deployable for standalone
work. The coordinator is optional to their technical independence; its role in
the organization experience is the primary entry point and conversational
coordinator.

## Conversational and reactive Chief of Staff

The end goal is an **agent-powered organization**, with specialist ownership,
independent work and human accountability. Chief of Staff has two incoming paths: an owner conversation and permitted
signals from independent specialist runs. Chief of Staff must answer follow-up
questions, explain evidence and status, ask targeted clarifications and route
HITL while the fleet works. It must also react to an autonomous employee run it
did **not** dispatch. The top-down deal flow later on this page is one journey;
it is not the whole coordinator behavior.

Its agent uses a native reasoning/tool loop for planning, interpretation,
clarification and response. Its harness owns durable goals/turn context, scoped
status and event subscriptions, task/review adapters, current-authority checks,
finite concurrency/spend/time, checkpoint/retry/cancellation and required evals.
Deterministic supervisor state prevents invalid effects; it does not replace
agent reasoning. A chat frontend wrapped around a fixed DAG is insufficient for
the intended colleague behavior.

All fourteen specialists similarly need solo conversation and solo bounded
autonomy through their own harnesses. Autonomous activation is opt-in and does
not require the coordinator. Human review remains the default; an installed
future #831 owner policy can approve only configured exact actions that satisfy
its checks. Chief of Staff can explain a policy outcome but never author one.

## Proposed reactive sequence: independent autonomous run and owner conversation

```mermaid
sequenceDiagram
    autonumber
    participant T as Opted-in schedule or source trigger
    participant W as Independent specialist agent and harness
    participant S as Durable signals and current-status adapter
    participant C as Conversational Chief of Staff agent and harness
    actor O as Owner or domain reviewer
    T->>W: Authenticated event ID, exact source revision, scope and finite limits
    W->>W: Deduplicate, checkpoint and run native reason-tool-observe loop
    Note over T,W: Eval placement: opted-in activation, source rights, scope and bounded execution
    W-->>S: Started, progress, evidence gap or review-needed signal with exact refs
    S-->>O: Direct notification, even when Chief of Staff is absent
    opt Chief of Staff subscription is configured and authorized
        S-->>C: At-least-once signal delivery with stable identity and revision refs
        C->>S: Reconcile authoritative current task, product, eval and review state
        Note over S,C: Eval placement: signal origin, isolation, dedup, stale revision and restart safety
        C->>C: Reason about blocker, permitted follow-up and human decision needed
        C-->>O: Evidence-linked status and targeted question or exact HITL request
        O->>C: What changed, why is this blocked, or can we revise the question
        C->>S: Read scoped status and permitted evidence, no private specialist chat
        S-->>C: Current refs, limitations and allowed next actions
        C-->>O: Answer and proposed bounded action, explain required authority
        alt Reviewer uses exact enrolled review interface
            O->>W: Authenticated approve, reject or request-changes on exact packet
            W->>W: Revalidate qualification, sources, policy, action and idempotency
            W-->>S: Verified decision, resumed work or remaining blocker
        else Owner corrects inputs or directs a new scoped follow-up
            O->>C: Corrected source or question and permitted limits
            C->>W: New correlated assignment revision, invalidate affected dependencies
            W-->>S: Revision and required fresh-review signals
        else Owner only acknowledges the notification in chat
            C->>C: Keep execution authority and review state unchanged
        end
        S-->>C: Current completion, failure, cancellation or new review-needed refs
        C-->>O: Explain outcome, evidence, remaining decisions and next allowed step
    end
```

Signal names describe proposed behavior, not new values silently added to the
existing event schema. Correlate event/delivery ID, customer/asset/employee,
run/task/revision, causal parent, product/source/eval/review refs and finite limits
through versioned records. The current event profile supplies much of the
metadata; qualification must define any additional business-state/delivery
adapter. At-least-once delivery plus deduplication is not a claim of exactly-once
physical execution. Current-state reconciliation and idempotent actions prevent
replayed or late signals from creating duplicate work or approval.

## Proposed reactive state and information flow

These are coordinator reaction stages, separate from child contract task states.
A received event never proves the work is current or approved. A signal is
acknowledged only after its reaction checkpoint is durable, with explicit retry
and dead-letter behavior for an unavailable adapter.

```mermaid
stateDiagram-v2
    [*] --> AwaitInput
    state "Owner message or permitted specialist signal" as AwaitInput
    state "Harness validates identity, scope, revision and causal state" as Validate
    state "Chief of Staff reasons, answers or selects permitted next action" as Reason
    state "Owner conversation: status, clarification and direction" as Conversation
    state "HITL exact domain review remains pending" as Review
    state "Route bounded follow-up through specialist harness" as Followup
    state "Persist reaction, dedup key and current outcome" as Checkpoint
    AwaitInput --> Validate: Message or event ID, task/run refs and allowed artifacts
    Validate --> Reason: Current authoritative state and minimized context
    Validate --> Checkpoint: Duplicate, stale or cancelled signal, no new effect
    Validate --> Blocked: Unknown identity, missing rights or unavailable state
    Reason --> Conversation: Evidence-linked answer or targeted question
    Reason --> Review: Exact reviewer and packet refs, action stays paused
    Reason --> Followup: Existing authority, eligible dependency and remaining limits
    Conversation --> Validate: New message or corrected source/question revision
    Conversation --> Checkpoint: Read-only answer or acknowledgment, no approval inferred
    Review --> Validate: Verified backend decision or changed packet revision
    Followup --> Checkpoint: Correlated dispatch receipt, task and attempt refs
    Checkpoint --> AwaitInput: Durable reaction permits delivery acknowledgment
    Blocked --> Validate: Corrected rights/state or bounded retry
    Reason --> Stopped: Owner cancellation or limit exhausted
    Stopped --> Checkpoint: Cancellation refs, affected tasks and explicit next action
```

Conversational status questions read projections while a worker runs. Mutating
instructions are serialized and revisioned; they do not append to an active model
turn unsafely. A disconnected client can reconnect to current status/review refs.
No Chief of Staff subscription means the worker still runs, pauses and notifies
its owner directly. An unavailable required audit or authority service blocks the
protected effect; a failed notification does not invent an execution result.

## Proposed topology and responsibilities

The Chief of Staff uses **Hierarchical (Orchestrator-Worker)** for planning and
coordination. A deterministic supervisor controls dependencies, finite limits,
revision handling and HITL gates. Explicit state transitions do not require a
particular graph framework, database, transport or cloud host. Each worker keeps
its current standalone ADK mode and independent MCP backend.

```mermaid
flowchart TB
    Owner["Human owner: objective, scope, budget and final decisions"]
    COS["Chief of Staff agent: converse, reason, plan and react"]
    Signals["Independent-run signals and current-state subscriptions"]
    Triggers["Opted-in specialist autonomous activation"]
    Supervisor["Trusted supervisor: dependency revisions, limits, checkpoints and cancellation"]
    Registry["Qualified capability and task-adapter registry"]
    subgraph Foundation["Evidence and independent diligence"]
        QA["Quality Assurance: observed defects and disposition"]
        Research["Research Analyst: attributed corroboration"]
        Geo["Geologist: logs and formation findings"]
        Title["Title Analyst: holdings and exceptions"]
        Legal["Legal Analyst: cited requirements and counsel questions"]
        Market["Market Analyst: observed basis and price assumptions"]
    end
    subgraph Engineering["Technical and planning inputs"]
        Reservoir["Reservoir Engineer: forecasts and diagnostics"]
        Drill["Drilling Engineer: supplied design, costs and hazards"]
        Dev["Development Planner: activities, calendars and alternatives"]
        Infra["Infrastructure Planner: capacity, coverage and readiness"]
    end
    subgraph Synthesis["Advisory synthesis and communication"]
        Econ["Economist: explicit financial scenarios"]
        Risk["Risk Analyst: assumed downside and coverage"]
        Chair["Investment Chair: advisory trade-offs and dissent"]
        Report["Reporter: faithful private report"]
    end
    Reviewer["HITL: each domain owner on exact specialist work and action"]
    Checks["Eval placements: dispatch, source, output, handoff, synthesis and execution"]
    Tools["Independent per-employee qualified MCP attachment policies"]
    Owner <-->|Conversation, status questions, clarification and direction| COS
    Triggers -->|Bounded standalone run, no coordinator required| Foundation
    Triggers -->|Bounded standalone run, no coordinator required| Engineering
    Foundation -->|Scoped progress, blocker, review and outcome refs| Signals
    Engineering -->|Scoped progress, blocker, review and outcome refs| Signals
    Synthesis -->|Scoped progress, blocker, review and outcome refs| Signals
    Signals -->|Direct owner notification| Owner
    Signals -->|Authorized consumer rechecks current state| COS
    COS <--> Supervisor
    COS <--> Registry
    COS --> Foundation
    Research -->|Reviewed source refs and disagreements| Geo
    Geo -->|Reviewed formation and well scope| Reservoir
    Geo -->|Reviewed formation and depth evidence| Drill
    Reservoir -->|Forecast and well scope| Dev
    Drill -->|Design scope, quoted costs and phases| Dev
    Title -->|Reviewed ownership and constraints| Legal
    Legal -->|Reviewed requirement refs| Infra
    Dev -->|Demand and timing for selected revision| Infra
    Infra -.->|Changed readiness causes a new plan revision| Dev
    Reservoir -->|Explicit normalized forecast basis| Econ
    Market -->|Reviewed price assumptions| Econ
    Title -->|Reviewed ownership and burden basis| Econ
    Dev -->|Reviewed cost and timing scope| Econ
    Infra -->|Reviewed capacity and quoted costs| Econ
    Econ -->|Reviewed scenario and assumptions| Risk
    Foundation -->|Plan-required reviewed artifacts and unresolved defects| Chair
    Engineering -->|Plan-required reviewed alternatives and limits| Chair
    Risk -->|Downside, coverage and dissent| Chair
    Chair -->|Reviewed advisory packet| Report
    Report -->|Exact privately stored report and pending decisions| Owner
    Reviewer -.-> Foundation
    Reviewer -.-> Engineering
    Reviewer -.-> Synthesis
    Tools -.->|Selected tools, config revisions and effective capability refs| Foundation
    Tools -.->|Selected tools, config revisions and effective capability refs| Engineering
    Tools -.->|Selected tools, config revisions and effective capability refs| Synthesis
    Tools -.->|Chief of Staff has its own permissions, no inherited worker credentials| COS
    Checks -.-> Supervisor
    QA -.->|Observed checks at required input and output boundaries| Engineering
    QA -.->|Immutable defects remain visible| Synthesis
```

Arrows represent artifact flow through the supervisor, not direct calls or shared
private memory between employees. Every worker uses its default paired MCP and any additional
owner-configured tools allowed by its own qualified harness bindings. Independent authorized branches may proceed while another awaits
review; dependent work waits for current prerequisites and the required review.
Planning feedback creates a new scoped revision with finite follow-ups, rather
than an unlimited Development/Infrastructure cycle.

The activation adapter can target **any opted-in role**; grouping arrows keep
the diagram readable. The signal path includes Synthesis roles as well. All
scheduling and signal delivery remains proposed implementation work. The two
reactive diagrams above cover employee-originated runs; the following sequences
cover owner-originated fleet work.

## Additional MCP tools in organizational work

Each employee can have a different permitted set of additional MCP tools.
Chief of Staff delegates against current effective qualified capabilities, not an
assumption that every role has every server. It can also use its **own** approved
attachments. It cannot grant a tool to a worker or inherit that worker's access.
The [shared attachment proposal](../../docs/proposed-mcp-tools.md) defines the
mechanism and the milestone issues, including [#1010](https://github.com/ryemyster/ShaleYeah/issues/1010).

Assignments, work and signals retain the relevant binding/schema/qualification
revision and allowed tool/source identity. Required tool loss, revocation or
schema change blocks affected dependencies and requests correction/requalification;
optional failures are explicit. Current exact specialist review and any protected
external operation remain enforced where the action executes. These are proposed
behaviors, not an existing generic tool-loader service.

## Information crossing each handoff

A child assignment references existing `task-assignment`, permitted inputs,
bounded `context-manifest`, employee capability/charter and current review/eval
policy. Proposed supervisor metadata holds parent/dependency revisions,
attempt/idempotency references, concurrency, deadline and budget. These are
versioned referenced artifacts, not extra fields added to employee 0.1.0.

| Producer → recipient | Information passed | Gate before the recipient may use it |
| --- | --- | --- |
| Owner tool configuration → employee harness / Chief of Staff capability view | Current server/tool namespace, selected schema/profile/qualification and config revisions, required/optional capabilities, narrowed scope and health; no credential value | Approved per-principal binding and current rights; discovery is not domain or approval authority |
| Independent autonomous run → Chief of Staff / owner | Stable signal/delivery ID, scoped employee/run/task/revision, status, causal and permitted work/source/eval/review refs, blocker and allowed next action | Authenticated origin, authorized subscription, dedup/revision/cancellation and current-state reconciliation; direct owner delivery works without coordinator |
| Owner conversation → Chief of Staff → specialist harness | Status question, clarification/correction or permitted follow-up with exact task refs | Read-only questions do not mutate active work; new instructions are serialized/revisioned, and review decisions still use the exact backend interface |
| Owner → Chief of Staff | Question, completion criteria, customer/asset scope, permitted sources/revisions, required roles/reviewers, budgets and deadline | Validate identity, scope, finite limits, source access and acceptance profile; HITL for unresolved plan/authority choices |
| Chief of Staff → any employee | Exact child/task revision, outcome, permitted evidence and product refs, context/eval/review policies and remaining limits | Capability/adapter compatibility, narrowed employee scope, context sufficiency and current rights |
| QA → supervisor / producing owner | Immutable observed PASS/FAIL/UNTESTED/ERROR, counts, exact result/source refs and separate disposition | Required rule denominators complete; critical defects block eligible dependents; disposition cannot rewrite observations |
| Research → Geologist / other specialists | Attributed excerpts, publication/data/retrieval dates, duplicates, coverage gaps and unresolved disagreements | Research owner review plus recipient rights and relevance; interpretation remains explicitly unverified where appropriate |
| Geologist → Reservoir / Drilling | Exact log findings, well/formation IDs, depth/curve units and uncertainty | Domain review, current sources and supported analytical scope; no implied reserves or design clearance |
| Reservoir → Development / Economist | Forecast alternatives, well/completion scope, fit/holdout diagnostics, units/time basis and assumption refs | Reservoir review and independent numeric checks; explicit authorized normalization before downstream export |
| Title / Legal → planning / Economist / Chair | Reviewed ownership/burden basis, instrument/provision citations, declared applicability, conflicts and unanswered questions | Current land/counsel review for the particular claim; advisory recording is not legal clearance |
| Market → Economist / Chair | Dated observed basis, location/period/units, explicit future price assumptions and conversion basis | Commercial review, source freshness and observed/assumed distinction |
| Drilling → Development / Economist / Risk | Supplied design refs, scoped quotes, sequential phases, hazards and offset applicability | Engineer review; preserve missing design, safety and cost evidence; no spud/field authority |
| Development ↔ Infrastructure | Selected revision of demand/timing, resource/readiness windows, capacity/geographic coverage, costs and requirements | Each domain review; reconcile feedback under a new revision and bounded replan; never run a cyclic dependency without explicit inputs |
| Planning + Market + Title + Reservoir → Economist | Permitted reviewed source refs and explicit operator-prepared cash flows, ownership, currency, period and discount assumptions | Authorized conversion into Economist's actual input contract; a forecast is not a cash-flow series |
| Economist → Risk / Chair | Exact financial metrics, unavailable IRR/payback, scenario revisions, signs/currency/periods and assumptions | Financial review and independent arithmetic; operator supplies Risk's explicit joint distribution |
| Risk → Chair | Conditional downside, joint-scenario assumptions, coverage, severe exceptions and residual uncertainty | Risk owner review; no inferred real-world probabilities or automatic residual-risk acceptance |
| All plan-required work → Investment Chair | Original work/request/decision refs, exact source hashes, mandate/economic basis, current enrollment/policy, dissent and unresolved limits | Check every required specialist/eval/review and any QA blocker; Chair cannot overrule a domain reviewer |
| Chair + reviewed specialists → Reporter | Exact advisory synthesis and permitted original findings, audience, template and disclosures | Required source/review coverage; preserve limitations and differing opinions |
| Reporter / Chief of Staff → owner | Privately stored approved report, source/eval/review manifest, cost/effort observations, open decisions and recommended next action | Exact report release gate and final completion check; separate owner/committee decision for capital, transactions or publication |

Each returned product retains evidence, assumptions, uncertainty, blockers and
review status. Transport success is not accepted work. Cross-customer comparisons
use separately scoped tasks and only authorized summaries. No employee receives
another employee's full private chat, source access token or human approval grant.

## Proposed sequence: evidence and engineering

For readability, the complete case is split into two consecutive sequences.
Each returned **reviewed packet** below abbreviates that specialist's local
sequence: current sources → bounded analysis → actual-output checks → domain
judgment → separate exact-revision HITL → qualified private recording. Those
steps are expanded in [each specialist page](../../docs/proposed-topology.md#specialist-map).
No callback from a worker is treated as evidence of its own approval.

```mermaid
sequenceDiagram
    autonumber
    actor O as Human owner and domain reviewers
    participant C as Chief of Staff and supervisor
    participant Q as Quality Assurance
    participant RS as Research Analyst
    participant G as Geologist
    participant T as Title Analyst
    participant L as Legal Analyst
    participant M as Market Analyst
    participant R as Reservoir Engineer
    participant D as Drilling Engineer
    O->>C: Goal, source revisions, required roles, reviewers and finite limits
    C-->>O: Bounded plan and unresolved authority or input choices
    O->>C: HITL resolve plan choices and required reviewer policy
    Note over C,Q: E1 eval placement: route, source rights, context, budgets and prerequisite completeness
    C->>Q: Intake snapshots and approved quality-rule profile
    Q-->>C: Immutable observed checks and separately reviewed disposition refs
    alt Required intake check is FAIL, UNTESTED or ERROR
        C-->>O: Block affected branches with exact defect and correction request
    else Required intake conditions satisfied
        par Subsurface evidence
            C->>RS: Bounded research questions and permitted original sources
            RS-->>C: Reviewed excerpts, dates, gaps and disagreements
            C->>G: LAS logs and permitted research packet refs
            G-->>C: Reviewed geological observations, units and limitations
        and Land and legal diligence
            C->>T: Examination scope, instrument inventory and share basis
            T-->>C: Reviewed holdings, burdens, missing records and exceptions
            C->>L: Exact provisions and permitted Title questions
            L-->>C: Reviewed applicability, constraints and counsel-required decisions
        and Commercial basis
            C->>M: Dated regional observations and explicit future assumptions
            M-->>C: Reviewed price scenarios, period/location basis and gaps
        end
        Note over C,M: E2 eval placement: each actual output, source coverage and exact specialist review refs
        par Forecast work after geological prerequisite
            C->>R: Production exports, explicit assumptions and reviewed geological refs
            R-->>C: Reviewed forecasts, diagnostics, time basis and uncertainty
        and Supplied drilling alternatives
            C->>D: Supplied well designs, geological refs, quotes and hazards
            D-->>C: Reviewed design scope, costs, phases and hazard exceptions
        end
        Note over C,D: E3 eval placement: handoff revisions, units, rights, assumptions and preserved dissent
        C->>C: Checkpoint accepted refs and eligible planning dependencies
    end
```

If a branch lacks a required input, the supervisor reports that blocker; it does
not manufacture the missing role's answer. Parallelism is bounded by trusted
concurrency/spend limits, with independent context and credentials for each task.

## Proposed sequence: planning, synthesis and owner handoff

This continues only for eligible work from the previous sequence. If the owner's
question only needs geology, the workflow finishes after that bounded scope.

```mermaid
sequenceDiagram
    autonumber
    actor O as Human owner and domain reviewers
    participant C as Chief of Staff and supervisor
    participant DP as Development Planner
    participant IP as Infrastructure Planner
    participant E as Economist
    participant R as Risk Analyst
    participant Q as Quality Assurance
    participant I as Investment Chair
    participant P as Reporter
    C->>DP: Reviewed well/forecast/design scope, activities, calendars and constraints
    DP-->>C: Reviewed alternatives, timing, costs and demand refs
    C->>IP: Selected plan revision, peak demand, capacity/layer/quote evidence
    IP-->>C: Reviewed capacity, readiness, cost and requirement alternatives
    opt Infrastructure changes the planning basis
        C-->>O: Exact conflict and bounded replan request
        O->>C: Corrected input or plan choice, new revision and remaining limits
        C->>DP: Revised readiness and exact affected planning refs
        DP-->>C: Fresh reviewed plan revision, previous dependents invalidated
    end
    C-->>O: Request explicit normalized financial inputs from reviewed basis
    O->>C: Permitted cash-flow export, ownership, currency, period and assumptions
    C->>E: Current financial sources plus reviewed Market and planning refs
    E-->>C: Reviewed financial scenarios, metrics and unavailable measures
    C->>R: Risk register, operator policy and explicit joint-scenario assumptions
    R-->>C: Reviewed assumed downside, coverage, severe exceptions and dissent
    C->>Q: Exact selected source/work revisions and approved output-rule profile
    Q-->>C: Immutable observations and separate reviewed disposition
    Note over C,Q: E4 eval placement: cross-role basis, required coverage, current reviews and unresolved defects
    alt Required product, review, check or judge is nonpassing or unavailable
        C-->>O: Blocked dependencies and precise correction or domain-review request
    else All plan-required prerequisites satisfied
        C->>I: Original required work/review refs, mandate, economics and dissent
        I-->>C: Reviewed advisory investment packet and owner decisions
        Note over C,I: Judge needed: independent synthesis quality and investment-owner trade-offs
        C->>P: Reviewed advisory packet, original specialist refs, audience and disclosures
        P-->>O: Exact report revision for separate HITL review
        O->>P: Authenticated exact private-release decision
        Note over P: E5 eval placement: report fidelity, current authority, qualification and private destination
        P-->>C: Privately stored reviewed report and idempotent receipt
        C->>C: E6 completion check against required work, evals, reviews and open decisions
        C-->>O: Evidence manifest, approved report, limits and requested consequential decisions
        Note over O,C: Final HITL: owner or committee controls capital, binding bids, contracts and publication
    end
```

The private report is a reviewable advisory deliverable. Capital approval,
external distribution, legal clearance and field execution each require their
own authority at the executing boundary; none is an automatic next step.

## Proposed state diagram with agents and data

The states below describe **supervisor stages**. They are not new values for
`task-assignment.status`. Every child continues to use `assigned`, `running`,
`awaiting_review`, `blocked`, `completed`, `failed` or `cancelled`; its review is a
separate record. Each stage may contain a mix of running and awaiting-review
children, so one blocked branch does not erase independent progress.

```mermaid
stateDiagram-v2
    [*] --> Active
    state "Active scoped goal and its employee tasks" as Active {
        [*] --> Intake
        state "Owner goal, scoped sources, limits and named reviewers" as Intake
        state "Chief of Staff plan and E1 eligibility checks" as Plan
        state "HITL resolve plan and authority choices" as PlanReview
        state "QA intake checks and defect evidence" as IntakeQA
        state "Research, Geologist, Title, Legal and Market" as Evidence
        state "Reservoir Engineer and Drilling Engineer" as Engineering
        state "Development Planner then Infrastructure Planner" as Planning
        state "HITL corrected basis and bounded planning revision" as Replan
        state "Economist with explicit financial inputs" as Finance
        state "Risk Analyst with explicit joint scenarios" as Risk
        state "QA output checks and E4 prerequisite reconciliation" as OutputQA
        state "Investment Chair advisory synthesis and domain HITL" as Investment
        state "Reporter draft, fidelity checks and exact HITL release" as Reporting
        state "Chief of Staff E6 completion and owner handoff" as Finish
        Intake --> Plan: Question, source/policy revisions, budget and deadline
        Plan --> PlanReview: Required roles, dependencies, acceptance and unresolved choices
        PlanReview --> IntakeQA: Owner-resolved plan, permitted sources and review policy
        IntakeQA --> Evidence: Required checks satisfied, immutable QA refs retained
        Evidence --> Engineering: Reviewed logs, research, title, legal and price basis
        Engineering --> Planning: Reviewed forecasts, designs, costs, phases and hazards
        Planning --> Replan: Readiness or capacity changes selected plan basis
        Replan --> Planning: New scoped revision, fresh review and remaining limits
        Planning --> Finance: Reviewed cost/timing plus explicit normalized cash flows
        Finance --> Risk: Reviewed metrics and operator-declared downside assumptions
        Risk --> OutputQA: Reviewed loss/coverage packet and all selected work refs
        OutputQA --> Investment: Current required products, evaluations and domain reviews
        Investment --> Reporting: Reviewed advisory synthesis, source refs and dissent
        Reporting --> Finish: Exact privately released report and current receipt
    }
    Finish --> Delivered: Required scope satisfied, pending owner decisions explicit
    Active --> Blocked: Any stage lacks required input, check, judge, review or current authority
    Active --> Cancelled: Authorized cancellation, checkpoint affected children
    Active --> Failed: Permanent failure or bounded retry/limit exhausted
    Blocked --> Plan: Corrected revision, invalidate affected descendants only
    Blocked --> Cancelled: Owner cancels
    Delivered --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

The parent Active → Blocked transition applies at **every** inner stage: missing
capability/input/rights, QA FAIL/UNTESTED/ERROR, nonpassing numeric/evidence/domain
checks, unavailable required judge, infeasible or unknown planning basis,
missing exact review, mandate conflict, stale release or omitted required work.
The current stage and affected references stay in the blocker checkpoint.
Cancellation, deadline/cost exhaustion and permanent failures also apply at every
active stage.
Exhausted limits stop dispatch; they never imply successful completion. A goal
can deliver its scoped advisory report while still listing decisions owned by
the human. It cannot claim a broader approved investment or operation.

## First pilot: Geologist and Research Analyst only

The initial pilot answers one permitted asset's geological questions, including a
corrected-input follow-up. It excludes all-fleet investment analysis, binding
transactions and publishing. Its owner, source policy, required review and finite
limits must be configured explicitly.

```mermaid
sequenceDiagram
    autonumber
    actor O as Human owner
    participant C as Chief of Staff and trusted supervisor
    participant G as Geologist and Geowiz
    participant R as Research Analyst and Research MCP
    actor H as Enrolled domain reviewers
    O->>C: One asset question, versioned sources, limits and completion criteria
    Note over C,G: Eval placement: correct two-role routing, authorized context and finite limits
    C->>G: Geological task and permitted LAS refs
    G-->>C: Preliminary gaps and bounded research questions
    C->>R: Corroboration task, exact questions and allowed source refs
    R-->>H: Exact attributed research packet and qualification for HITL
    H->>R: Separate exact-revision research decision
    R-->>C: Reviewed research refs, dates, gaps and disagreements
    C->>G: Permitted reviewed research refs, preserve conflicts
    G-->>H: Exact geological work and qualification for HITL
    H->>G: Separate exact-revision geological decision
    G-->>C: Reviewed findings, uncertainty, blockers and product refs
    Note over C,H: Judge needed: domain support and relevance, not agreement by model confidence
    Note over C: Eval placement: actual outputs, source/review preservation and completion integrity
    alt Required evidence, evaluation or review missing
        C-->>O: Blocked or partial packet with precise next action
    else Bounded pilot acceptance criteria satisfied
        C-->>O: Source-linked findings, disagreements and requested owner decision
    end
```

A preliminary gap question is not a completed finding or reviewed geological
conclusion. The supervisor may request Research while Geologist remains running
or blocked; only eligible reviewed results become accepted prerequisites.

## Revision, restart and HITL recovery

```mermaid
sequenceDiagram
    autonumber
    actor H as Reviewer or owner
    participant S as Durable supervisor and current-authority checks
    participant W as Affected specialist and paired MCP
    participant D as Dependent work
    W-->>S: Pending review ref, exact task/product revision and attempt checkpoint
    H->>S: Corrected source revision or request changes with reason
    S->>S: Preserve old evidence and invalidate affected descendants and stale approval
    S-->>D: Mark old dependency unusable, stop affected dispatch
    S->>W: New bounded assignment with current permitted refs
    Note over S,W: Eval placement: revision, source rights, budget and context checks before redispatch
    W-->>S: New product and required evaluation refs
    S-->>H: Exact new review packet, unresolved differences and action
    H->>W: Separate authenticated decision at the executing review boundary
    opt Supervisor or worker restarts
        S->>W: Query current review and action receipt, reconstruct permitted refs
        W-->>S: Current status and idempotent receipt, no grant inferred from chat
    end
    Note over S,D: Eval placement: restart, duplicate, late-result and cancellation invariants
    alt Current checks and exact review satisfied within limits
        S->>D: New eligible dependency refs and scoped continuation
    else Rejected, stale, cancelled, required judge unavailable or budget exhausted
        S-->>H: Keep affected work nonpassing, return reason and next action
    end
```

Persist dispatch/result/review checkpoints before dependent effects. Reconcile an
uncertain protected action by its receipt rather than repeating it blindly.
Transient failures get bounded retries; denied authority, permanent failures,
invalid input and missing required judges need correction. Late or duplicate
results after cancellation/supersession cannot advance a dependency. Source
revocation invalidates derivative work and reviewed shared knowledge transitively.

## Judge and evaluation placement plan

These locations specify required coverage, not a new evaluator implementation.
The role-local pages identify their exact checks and human owners.

| Placement | What it checks | Judge / consequence |
| --- | --- | --- |
| E1 before plan/dispatch or signal reaction | Conversation continuity, independent-run signal origin/dedup/revision, role routing, required source/adapter capability, narrowed scope, sufficient context and finite limits | Deterministic trusted supervisor; owner resolves scope/authority choices |
| E2 after each employee's actual output | Role arithmetic, evidence/coverage, units/dates, actual final response, preserved unknowns and source/review refs | Independent installed deterministic checks; domain professional judges meaning; optional independent model judge for approved qualitative rubric |
| E3 at each accepted handoff | Current source/product/task/policy revisions, recipient rights, dependency review, normalized basis and retained dissent | Deterministic host/supervisor with receiving specialist; failure blocks the dependent branch |
| E4 before investment synthesis | All plan-required products/evals/reviews, QA critical defects, cross-role assumptions and unresolved conflicts | Deterministic reconciliation plus relevant domain humans; no missing role or failed judge is silently skipped |
| E5 before protected private recording or report release | Exact authenticated human decision, qualified actual work, current source rights, action, destination, audit and idempotency | Executing backend; coordinator, QA and model judges cannot issue their own grants |
| E6 before final owner handoff | Completion against the approved question, no omitted denominator, explicit limitations and pending human decisions | Deterministic supervisor plus owner acceptance; Investment Chair remains advisory |
| Offline before release / reviewed learning | Both activation modes, owner follow-ups during autonomous work, employee-originated signals with/without coordinator, duplicate/stale/restart delivery, control, capability-boundary, missing source/judge, conflicting work, stale approval, cancellation/restart/replay, budget and human-burden cases | Frozen dataset with expert labels, deterministic invariants and configured independent model judge; reviewer approves versioned promotion only after required passes |

Keep judge provider/model/rubric versions independent from the candidate. A failed,
invalid or unavailable required qualitative judge is nonpassing. Optional scores
cannot compensate for missing source rights, required human review or failed
mandatory checks. Neither the Chief of Staff nor the employee can lower its own
acceptance threshold, promote raw output into shared memory or silently change a
skill. Offline eval and reviewed promotion sit outside the main task path.

Use [the charter's case matrix](../../docs/chief-of-staff-role.md#future-case-specifications-and-first-pilot)
for the first pilot and [the shared evaluation framework](../../evaluations/README.md)
for version-bound evidence. Measure observed cost, latency, review minutes,
corrections/reopens and outcome against the same human-reviewed task where a
baseline exists; unmeasured values stay unavailable. Diagram rendering validates
syntax and layout, not runtime correctness or professional acceptance.

The [behavioral ticket review](../../docs/proposed-topology.md#behavioral-ticket-review) maps this clarified goal to #676, #821, #827, #828, #832 and #834. Reactive consumer conformance can use fixtures in #827; #828 supplies the live opted-in activation-to-reaction proof without changing the earlier delivery order.
