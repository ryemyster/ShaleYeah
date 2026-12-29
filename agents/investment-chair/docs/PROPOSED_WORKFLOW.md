# Investment Chair: proposed topology and workflow

**Built since this was written:** the [service](../README.md#talk-to-it) for conversations (#977), attached
tools (#1009), memory (#979), lessons (#981) and the owner's [policies](../../../servers/decision/docs/AUTONOMY.md) (#982).
Still proposed: autonomous runs (#828), handoffs between employees and the Chief of Staff.

Status: **design proposal**, grounded in the current package and backend. The
flow diagrams organize existing boundaries and mark where further quality checks
belong. They do not implement a new runtime, a deployed judge or fleet routing.

The employee remains **Stand-alone Agent with Progressive Disclosure (Skills)**:
one ADK specialist selects bounded tools and evidence as needed. It uses
**Decision MCP**. Its protected private-record action already has a separate
backend-enforced human review boundary. Future employee hosting, shared memory,
learning, autonomy and cross-agent handoffs need their own qualification.

See the [fleet proposal](../../../docs/proposed-topology.md),
[overall orchestration](../../../orchestrator/docs/PROPOSED_WORKFLOW.md),
[current architecture](ARCHITECTURE.md), [role](../README.md),
[agent definition](../app/agent.py) and
[backend input evidence](../../../servers/decision/docs/INPUTS.md).

## Agent, harness and two ways to work

For the organization, **Chief of Staff is the primary conversational entry point**.
It delegates a scoped question to this domain employee and brings its results,
signals and HITL needs back to the owner. Direct conversation with the specialist
remains available for standalone use.

The end goal is the **same Investment Chair employee** in both modes below.
The model reasons, chooses a tool or a clarification, observes the result and
continues until it reaches a bounded outcome. The harness runs that native ADK
loop and supplies identity, configured model/skills, scoped context, tool access,
limits, checkpoints, events and evaluation/review enforcement. The deterministic
MCP analysis and review state machine are parts of the employee's environment;
they are not the whole agent.

| Mode | Trigger and agent behavior | Harness and human interaction |
| --- | --- | --- |
| Solo conversational | An authenticated person asks a question, supplies a correction or follows up; the employee can reason, retrieve evidence, call tools and ask targeted clarifications over multiple turns | Host serializes task mutations, retains permitted bounded turn context and streams progress/review requests; status questions need not restart a run |
| Solo autonomous | An opted-in schedule, source revision or authorized assignment starts a bounded run of the same reasoning/tool loop without a person prompting each step | Host validates the trigger, deduplicates, assigns exact scope/limits, checkpoints and emits outcome/review/blocker signals; protected actions still need current authority |

Current source has the native specialist/runner and scoped context/review pieces.
The complete conversational service is #821; scheduled/event activation is #828.
Other roles adopt the shared host in their hardening work. Autonomous execution
does not require a Chief of Staff. If configured, the host sends scoped signals
to the **conversational Chief of Staff**, which can explain them, coordinate
follow-up and route HITL. When it is absent, the owner still receives the signal
and the specialist remains usable directly. This reactive path is proposed
behavior, not a delivered event subscription or orchestration service.

Autonomous work does not automatically approve its own result. Human review is
the default. An installed owner-authored policy may
approve a configured exact action after required checks; policy miss, kill switch
or unresolved blockers routes to a human. The employee and Chief of Staff cannot
create that authority. Binding-action limits remain subject to the reviewed ADR.

## Responsibility and information

| Item | Role-specific content |
| --- | --- |
| Agent used | Investment Chair; no child agents. Proposed consumers below are separate employees |
| Inputs | Case-plan JSON; evidence-corpus JSON with original specialist work/review records; mandate/current-reviewer-policy JSON; supplied economic values, price/cost limits and portfolio exposure |
| Analysis | Reconcile diligence, supplied bid limits and portfolio fit |
| Output | Canonical work and investment objects retaining original specialist reviews, dissent, economic units/periods/bases, exact spend/bid bounds, portfolio fractions and unresolved decisions. |
| Proposed upstream handoff | The case plan names required reviewed specialist work; Economist, Risk, Title/Legal and planning inputs are included where required rather than forcing all 14 roles on every case |
| Proposed downstream handoff | Reporter receives reviewed advisory synthesis with source-review limits and dissent; the human owner decides capital and transaction actions |
| Missing or uncertain data | Missing required specialist review, stale policy or incompatible valuation basis blocks readiness; the Chair cannot override counsel, QA or another specialist |
| Human-owned decisions | Capital allocation, binding bid/transaction, legal/fiduciary conclusions, publication and shared-memory promotion |

The descriptions above name logical data, not new contract fields. Handoffs use
exact permitted artifact and review references under the existing
[employee contracts](../../../contracts/README.md). Each recipient receives a new
scoped assignment. Private chats, credentials and approval grants are excluded.
A reviewed product is reauthorized for the recipient; review alone grants no
cross-employee or cross-customer access.

## Additional owner-provided MCP tools

The paired **Decision MCP** remains the default role backend. The target
also lets this employee attach multiple qualified existing MCP servers and select
their namespaced tools through owner configuration, which is [built](../README.md#give-it-more-tools). The [shared attachment proposal](../../../docs/proposed-mcp-tools.md)
defines the common loader, credentials, discovery, allowed tools, qualification,
revocation and authority behavior; this role adopted it through [#1009](https://github.com/ryemyster/ShaleYeah/issues/1009).

The same tool-binding revision applies to conversational, autonomous and delegated
runs. Compatible additions should need configuration rather than edits to this
agent's source. New protocol/auth/normalization profiles need an explicitly
reviewed adapter. Unknown metadata or returned text cannot widen source rights,
change this role's meaning or bypass `prepare_investment_review` / `record_investment_packet`. Required
tool loss/schema change blocks affected work; optional failures remain visible.
An external protected command stays unavailable unless its executing authority
can be enforced and qualified.

## Proposed topology

```mermaid
flowchart TB
    Chat["Standalone specialist user or enrolled reviewer"]
    OrgChat["Organization user: primary conversation"]
    Trigger["Opted-in autonomous trigger: schedule, source revision or assignment"]
    Host["Harness: task authority, native ADK Runner, budgets, checkpoints and events"]
    Agent["Investment Chair agent: reason, choose tool, observe and continue"]
    Context["Employee-private bounded context and turn references"]
    Backend["Decision MCP: evidence and bounded analysis"]
    Sources["Authorized exact source revisions"]
    ToolPolicy["Per-employee MCP bindings: selected tools, schemas and current grants"]
    Extra["Additional owner-provided qualified MCP servers"]
    Reviewer["HITL: Enrolled investment owner or committee reviewer"]
    Check["Eval placement: actual-output checks and independent judgment"]
    Stored["Exact authorized private work and receipt"]
    Signals["Scoped run signals: progress, blocker, review needed and outcome"]
    COS["Chief of Staff: organization entry, delegate and react"]
    OrgChat <-->|Primary conversation, results and HITL routing| COS
    Chat <-->|Standalone turns and permitted bounded history| Host
    COS <-->|Scoped delegation, follow-up and permitted work refs| Host
    Trigger -->|Authenticated event identity and deduplicated task| Host
    Host <-->|Authorized turns and bounded continuation| Agent
    Agent -->|Reconsider within finite run limits| Agent
    Host <-->|Reauthorize on each turn and restart| Context
    Host -->|Pin current tool/config qualification and bounded disclosure| ToolPolicy
    ToolPolicy -->|Allowed namespaced tools, never credentials| Agent
    Agent <-->|Extra tool requests through the guarded harness client| Extra
    ToolPolicy -->|Separate principal/server rights and credentials| Extra
    Agent <-->|Default typed role tools and observations| Backend
    Backend <-->|Source refs, exact bytes and current rights| Sources
    Agent -.->|Actual candidate and minimized evidence| Check
    Check -.->|Version-bound required results| Backend
    Backend -->|Exact source, work, context and action| Reviewer
    Reviewer -->|Separate authenticated decision| Backend
    Backend -->|Recheck qualification and exact authority| Stored
    Host -->|Correlated state and permitted artifact refs| Signals
    Stored -->|Receipt and product refs| Host
    Signals -->|Direct delivery also works without coordinator| Chat
    Signals -->|Authorized subscription and run refs| COS
    COS <-->|Exact domain review coordination when enrolled| Chat
    COS -->|Permitted follow-up or resume request, never an approval grant| Host
```

The check box is a design placement, not a new MCP tool or permission authority.
The host supplies trusted evaluation observations; the executing backend verifies
qualification. Model reasoning and native tool confirmation cannot approve work.

## Proposed sequence

Eval placements are Mermaid notes, so they show where a check belongs without
inventing an evaluator tool call. P1–P5 are defined below.

```mermaid
sequenceDiagram
    autonumber
    actor O as User or enrolled owner
    participant T as Opted-in trigger adapter
    participant C as Chief of Staff organizational entry
    participant H as Harness, scoped context and signals
    participant A as Investment Chair
    participant M as Decision MCP
    participant S as Authorized source revisions
    participant X as Additional qualified MCP tools
    actor R as Enrolled human reviewer
    alt Organization conversation through Chief of Staff
        O->>C: Question, clarification or follow-up for the organization
        C->>H: Delegate domain task with narrowed scope, refs and limits
    else Solo conversational specialist turn
        O->>H: Direct specialist question or follow-up, task/context refs and scope
    else Solo autonomous activation
        T->>H: Opted-in trigger ID, source revision, authorized task and finite limits
        H->>H: Authenticate, deduplicate and checkpoint before dispatch
    end
    Note over H,A: P1 eval placement: task, source rights, freshness and context sufficiency
    H->>A: Same employee harness, bounded assignment and permitted context
    loop Native ADK reasoning and tool loop within run limits
        A->>A: Reason about goal, choose evidence/tool or ask a clarification
        alt Default paired role tool
            A->>M: Typed bounded tool request under current authority
            M-->>A: Observed facts, source refs, limitations or explicit failure
        else Selected additional MCP tool
            A->>H: Server-qualified tool ID and typed arguments
            H->>H: Validate current binding, schema, grant, limits and required authority
            alt Binding and exact operation are currently permitted
                H->>X: Guarded call with separate server credential
                X-->>H: Bounded result, provenance or explicit failure
                H-->>A: Permitted observation with origin and configuration refs
            else Required qualification or exact action authority is missing
                H-->>A: Blocked capability or HITL pending, no external dispatch
            end
        end
        A->>A: Reconsider plan, continue or stop with a scoped outcome
    end
    A->>M: Read exact inputs needed for the proposed work
    M->>S: Validate current grants, hashes, scope and revisions
    alt Missing, stale, revoked or incompatible evidence
        S-->>M: Explicit gap or denied source
        M-->>A: Blocker and affected input refs
        A-->>H: Blocked or deferred, exact missing-input or clarification refs
        H-->>O: Direct targeted clarification or blocker notification
        opt Chief of Staff subscription is configured and authorized
            H-->>C: Correlated blocker signal and permitted task/evidence refs
            C-->>O: Explain the gap and request owner or domain action
        end
    else Evidence is current and permitted
        S-->>M: Reviewed diligence, mandate, economics and exposure
        M-->>A: Evidence, canonical analysis and limitations
        A->>M: draft_investment_packet
        M-->>A: Advisory investment packet and owner decisions and exact product refs
        Note over A,M: P2 eval placement: Original specialist work/request/decision hashes, current enrollment/policy, mandate arithmetic, price/cost bounds, portfolio fractions and actual output
        Note over A,R: P3 judge placement: independent interpretation and domain relevance
        alt Required check or selected required judge fails or is unavailable
            A-->>O: Nonpassing work, explicit repair or review blocker
        else Required quality checks satisfied
            A->>M: prepare_investment_review with exact candidate and evaluation refs
            H-->>O: Review-needed signal, exact packet ref and allowed next action
            opt Chief of Staff subscription is configured and authorized
                H-->>C: Review-needed signal with run/task/revision and reviewer-policy refs
                C-->>O: Conversational HITL request, evidence and why the run is paused
            end
            M-->>R: Exact inputs, work, context, qualification and requested action
            Note over M,R: HITL: inspect exact revision through separate authenticated interface
            alt Human requests changes
                R->>M: Changes requested with reasons
                M-->>A: Pending reference and correction request
                A-->>O: New revision needed, previous approval cannot carry over
            else Human rejects
                R->>M: Reject exact candidate
                M-->>O: Rejected, protected action remains blocked
            else Human approves exact private-record action
                R->>M: Current action-bound decision
                Note over M: P4 eval placement: revalidate rights, revision, qualification and exact approval
                H->>M: Trusted continuation of record_investment_packet
                alt Source, policy, context or approval changed
                    M-->>O: Stale continuation blocked, rework and fresh review needed
                else All execution bindings remain current
                    M-->>H: Idempotent private receipt and reviewed product refs
                    H-->>O: Work, evidence, limitations, eval and review refs
                    opt Chief of Staff subscription is configured and authorized
                        H-->>C: Completed run signal and current permitted product/review refs
                        C-->>O: Explain outcome, pending decisions and eligible follow-up
                    end
                end
            end
        end
    end
    opt Chief of Staff is configured and user asks status during an autonomous run
        O->>C: What changed, what is blocked, or what needs my review
        C->>H: Read current scoped task, evidence and review status
        H-->>C: Versioned status projection, no private chat or approval grant
        C-->>O: Evidence-linked answer and targeted next action
    end
    Note over H,R: P5 offline placement: replay cases before model, skill or policy promotion
```

Tool anchors in the current package are `read_investment_inputs, calculate_bid_strategy, analyze_portfolio_fit` and the review/action names
shown above. Canonical results come from the MCP backend; the employee's actual
returned response must also be checked. A correct backend object cannot rescue a
changed or unsupported final claim. The P3 check may be an approved rubric with
an independent model judge; the named professional remains responsible for domain
judgment. An unconfigured optional judge is absent, while an unavailable required
judge leaves its gate nonpassing.

## Proposed state diagram

Outer states use the current `task-assignment` status vocabulary. Inner running
steps explain the proposed business flow; they are not extra wire states.
Human approval is a separate review decision, never a task status.

```mermaid
stateDiagram-v2
    [*] --> assigned: Conversational turn or authorized deduplicated autonomous trigger
    assigned --> running: Same harness, current scoped assignment and permitted input refs
    state running {
        [*] --> InputCheck
        state "P1 input and context check" as InputCheck
        state "P1 current MCP bindings, schemas and allowed tools" as ToolsCheck
        state "Investment Chair reads exact evidence" as Evidence
        state "Reconcile diligence, supplied bid limits and portfolio fit" as Analysis
        state "P2 actual-output checks and P3 judgment" as Quality
        state "Prepare exact review packet" as Packet
        state "P4 revalidate and execute private action" as Execute
        state "Harness emits scoped status and review signals" as Signal
        InputCheck --> ToolsCheck: Scoped task and current tool policy revision
        ToolsCheck --> Evidence: Reviewed diligence, mandate, economics and exposure
        Evidence --> Analysis: Current source refs, units and limitations
        Analysis --> Evidence: Agent selects another authorized tool within limits
        Analysis --> Signal: Progress, blocker or review-needed observation
        Signal --> Analysis: Continue only if permitted, no event grants authority
        Analysis --> Quality: Advisory investment packet and owner decisions
        Quality --> Packet: Required checks satisfied, versioned results attached
    }
    Packet --> awaiting_review: HITL packet with exact source, product and context refs
    awaiting_review --> Execute: Separate human approval for exact action
    Packet --> Execute: Future installed owner policy matches exact action, checks and limits
    Execute --> completed: Current bindings and idempotent private receipt
    awaiting_review --> blocked: Changes requested or rejected, reasons retained
    InputCheck --> blocked: Missing or unauthorized input
    ToolsCheck --> blocked: Required tool, grant, schema or qualification unavailable
    Quality --> blocked: Required check or judge nonpassing or unavailable
    Execute --> blocked: Stale source, review, policy or qualification
    blocked --> assigned: Corrected assignment or product revision, fresh authority
    running --> failed: Permanent error or exhausted bounded retry
    running --> cancelled: Authorized cancellation, checkpoint retained
    awaiting_review --> cancelled: Owner cancels pending work
    blocked --> cancelled: Owner cancels blocked work
    assigned --> cancelled: Owner cancels before dispatch
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

| Transition | Information carried forward |
| --- | --- |
| assigned → running | Question, task/customer/asset/employee identity, input revisions, policy/eval profile and finite limits |
| InputCheck → Evidence | Reviewed diligence, mandate, economics and exposure; current read rights and bounded context manifest |
| Analysis → Quality | Advisory investment packet and owner decisions; exact work/source hashes, assumptions, unknowns and blockers |
| Packet → awaiting_review | Review request, exact product/context/evaluation references and requested private action |
| awaiting_review → Execute | Separately authenticated current decision; grant stays at the trusted executing boundary |
| Execute → completed | Private action receipt, product/evidence/evaluation/review references; downstream access checked separately |
| Any blocked revision → assigned | Correction reason and affected refs; new revision invalidates dependent work and stale approval |

Every significant transition emits a proposed scoped signal: started/progress,
clarification or evidence gap, review needed, changed revision, completed,
failed or cancelled. Signal labels here describe behavior, not extra event-schema
values. The host delivers directly to the owner and optionally to Chief of Staff
under a qualified subscription. An event consumer re-reads authoritative state;
arrival alone cannot approve, complete or resume the task.

Conversational follow-ups use retained permitted context and current revisions;
new instructions are serialized with active work, and material source/question
changes create the appropriate new revision. A completed run is not silently
reopened. A user may ask for status while autonomous work runs; a read-only status
answer does not mutate the active task.

On restart, restore references and accounting, then recheck current authority.
After an uncertain action result, reconcile its idempotent receipt before any
retry. Cancellation or a superseding revision prevents a late response from
advancing downstream work. Protected execution stops when audit is unavailable.

## Judge and eval placements

| Placement | What needs checking | Judge / failure behavior |
| --- | --- | --- |
| P1 before evidence use | Conversation continuity or opted-in trigger identity, deduplication, current additional-tool binding/schema qualification, scope, required inputs, rights, revision, freshness, context and finite limits | Deterministic trusted host/backend checks; gaps block the affected work |
| P2 after analysis and actual final output | Original specialist work/request/decision hashes, current enrollment/policy, mandate arithmetic, price/cost bounds, portfolio fractions and actual output | Independent deterministic references and installed role gates; mandatory failures block qualification |
| P3 before readiness for human review | Investment owner or committee judges trade-offs, mandate suitability, unresolved dissent and whether to proceed; domain questions return to their specialist | Domain professional; optional independent model judge for an approved qualitative rubric only; model score cannot waive a hard failure |
| HITL before protected action | Exact input/work/context/policy/eval revision and action | Enrolled investment owner or committee reviewer; request changes, reject or approve through the separate reviewer interface |
| P4 at executing backend | Current source rights, qualification, human decision, action binding and replay/audit safety | Deterministic backend gate; missing or stale authority blocks execution |
| P5 outside the task path | Both activation modes, follow-up continuity, autonomous-run signals with/without Chief of Staff, control, missing/stale-source, capability-boundary, changed-revision, failed-judge, restart, cancellation and replay cases | Frozen regression dataset plus deterministic, domain and configured qualitative judgments before release/learning promotion |

P1/P2/P4 describe existing enforcement boundaries and proposed coverage to retain
or extend. P3 marks where domain interpretation needs judgment; no always-on
model judge is claimed. P5 belongs in package-local `tests/eval/` and the shared
[evaluation framework](../../../evaluations/README.md), with reviewed versions
and results bound to the tested candidate. Runtime scorecards and reviewed
learning remain separately delivered capabilities. Passing an eval grants no
professional, capital, publication or source-sharing authority.
