# Proposed additional MCP tools for every employee

Status: **the shared mechanism is implemented (#995). The Geologist (#996), the Reservoir Engineer (#997) and
the Economist (#998) use it**. The other employees adopt it one by one. See [attach your own MCP servers](../sdk/employee/docs/TOOLS.md) for
what works today: reading only, one HTTP profile, and tools approved by digest. The rest of this
page is the original proposal. An owner should be
able to bring existing Model Context Protocol (MCP) servers, attach more than one
to an employee, and choose which tools it may use through configuration. This
page specifies the mechanism and qualification points.

The [fleet proposal](proposed-topology.md) makes Chief of Staff the organizational
entry point. Each domain employee also remains independently useful. Additional
tool attachments belong to **each employee's harness**, including Chief of
Staff's own harness. One shared implementation provides the machinery; each role
owns its allowed capabilities, domain interpretation, evals and human review.

## What exists and what is missing

| Current evidence | What it proves | Remaining gap |
| --- | --- | --- |
| [`load_mcp_config`](../sdk/python/shaleyeah_mcp/configuration.py) and [`MCPClientConfig`](../sdk/python/shaleyeah_mcp/client.py) | A configured independent endpoint, credential and bounded tool call | A versioned set of multiple server bindings, per-tool policy and configuration-only enrollment |
| [`create_geologist_agent`](../agents/geologist/app/agent.py) and the other thirteen factories | Native role reasoning with fixed registered tools | Add selected tools from additional servers without editing every agent for each compatible server |
| [ADR 0004 C2](../contracts/docs/0004-composition-conformance.md) | A compatible third-party backend can satisfy explicitly mapped role capabilities | Replacing a backend is different from attaching extra servers and newly qualified tools alongside it |
| [Credentials](credentials.md) (#815) and [service host](../sdk/employee/docs/SERVICE.md) (#821) | Shared credentials and a conversational host exist | Reuse these foundations; do not build a second secret resolver or reasoning runtime |
| #830 | Planned discovery of employees and their effective capabilities | Keep employee discovery distinct from each principal's private MCP attachment configuration |

## Owner experience and configuration boundary

1. Register an existing server with a stable alias, endpoint or owner-installed
   transport reference and a qualified protocol/authentication profile.
2. Supply a separate credential **reference**, select the employees allowed to
   use it, and narrow tools, scopes, destinations and limits per employee.
3. Discover bounded tool metadata and schemas, qualify the selected tools against
   the role's task/evidence/authority requirements, and review the resulting profile.
4. Enable the reviewed binding. A compatible additional server then needs
   configuration rather than a source edit in every employee. A new transport,
   auth scheme or domain normalization may need one explicitly installed reviewed
   adapter, with its own qualification.
5. Inspect effective tools and safe status, remove/disable a binding, or revoke
   its rights. Current runs revalidate affected capabilities and source/work/review
   revisions; configuration changes do not silently inherit approval.

This is the proposed owner flow. Current code does not yet implement these steps
as a complete configuration interface. Support is limited to profiles actually
qualified; the goal does not mean every server, schema, transport or auth scheme
works automatically. Discovery never downloads or executes server-supplied code.

| Configuration responsibility | Proposed information |
| --- | --- |
| Identity and compatibility | Stable server alias, installed adapter/protocol/auth profile, endpoint/transport, schema/version digest and qualification |
| Tool selection | Server-qualified tool identity, explicit allowlist and required/optional capability status; no silent name shadowing |
| Credentials and source rights | Separate owner/employee/server/purpose credential references, current source/task scopes, endpoint/destination policy and revocation |
| Limits and context | Timeout/call/cost/concurrency limits, bounded tool/schema/result sizes, metadata-first disclosure and task/config revision |
| Authority | Trusted query/command classification and current executing-boundary approval policy; server annotations alone are not trusted |
| Provenance and recovery | Tool/server/config/source/work/eval/review refs, correlation, checkpoints and idempotency/uncertain-effect handling |

These are logical requirements for a separately versioned private profile. Do not
add undeclared fields to employee 0.1.0 or expose credential values to the model.
A shared server can be attached to several employees using distinct permitted
bindings; one employee's attachment does not grant access to another.

## Proposed topology

```mermaid
flowchart TB
    Owner["Authenticated owner or tool-policy admin"]
    Chat["Organization conversation"]
    COS["Chief of Staff agent and its own harness"]
    Worker["Domain agent: native reasoning and tool selection"]
    Harness["Employee harness: scoped runtime and installed attachment loader"]
    Profile["Per-employee versioned tool bindings, grants and limits"]
    Default["Default paired role MCP"]
    Extra1["Owner-provided MCP A: selected qualified tools"]
    Extra2["Owner-provided MCP B: selected qualified tools"]
    Check["Eval placement: schema, role output, provenance and authority"]
    Reviewer["HITL: enrolled domain reviewer or installed owner policy"]
    Owner -->|Enroll, qualify, select tools, enable or revoke| Profile
    Chat <-->|Primary organizational entry| COS
    COS -->|Scoped domain assignment and capability refs, no credentials| Harness
    Profile -->|Current principal-specific snapshot| Harness
    Harness <-->|Bounded context, native turns and guarded tools| Worker
    Worker -->|Choose only qualified namespaced tools| Harness
    Harness <-->|Independent server credentials and current grants| Default
    Harness <-->|Independent server credentials and current grants| Extra1
    Harness <-->|Independent server credentials and current grants| Extra2
    Harness -->|Actual output and permitted provenance refs| Check
    Check -->|Non-waivable results, no approval authority| Reviewer
    Reviewer -->|Exact authenticated decision at executing boundary| Harness
    Harness -->|Scoped status, work, eval and review signals| COS
```

The loader is an installed reusable package boundary, not a mandatory central
proxy service. Default role tools can remain installed typed mappings. Added MCP
outputs are bounded untrusted observations until permitted evidence identity and
any required role normalization succeed. They do not become canonical domain work
or approved shared knowledge merely because a tool returned success.

## Proposed enrollment and use sequence

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner or tool-policy admin
    participant H as Employee harness and shared tool loader
    participant X as Existing owner-provided MCP server
    participant A as Domain agent or Chief of Staff agent
    actor R as Enrolled domain reviewer
    O->>H: Additional server alias, qualified profile, credential ref and selected tool policy
    H->>X: Authenticated bounded discovery under narrowed grants
    X-->>H: Tool metadata and schemas, not permission authority
    Note over H,X: Eval placement: compatibility, namespacing, schema digest, auth and metadata limits
    alt Unsupported, unsafe, conflicting or unqualified binding
        H-->>O: Explicit unavailable tool and qualification or correction needed
    else Selected binding qualifies
        H-->>O: Exact profile revision, effective tools, limits and review requirements
        O->>H: Authenticated enrollment or activation of reviewed profile
        H->>A: Bounded tool metadata for this employee, task and current profile
        loop Same native reasoning/tool loop in conversation or bounded autonomy
            A->>H: Select server-qualified tool and typed arguments
            H->>H: Recheck task/source/tool rights, current schema and limits
            alt Protected command lacks enforceable current authority
                H-->>R: Exact action packet for the qualified reviewer interface
                H-->>A: Pause or unavailable action, no authority inferred from chat
            else Authorized operation
                H->>X: Guarded dispatch with independently resolved server credential
                X-->>H: Bounded result or explicit failure and effect status
                Note over H,A: Eval placement: result schema, allowed provenance, role faithfulness and actual returned work
                H-->>A: Permitted observation with tool/server/config/source identity
            end
        end
        A-->>H: Work, assumptions, uncertainty and blockers
        H-->>R: Required exact domain work/action review, current qualification
        R->>H: Separately authenticated decision at the executing boundary
        H-->>O: Current receipt, safe status and work/eval/review refs
    end
```

An external command without an enforceable qualified execution/approval adapter
remains unavailable. Human review is the default; #831 applies only where its
owner-authored policy has been implemented, qualified and enabled. A model or
Chief of Staff cannot authorize another employee's tool use. Discovery and
registration do not prove domain correctness or source rights.

## Proposed binding state and run impact

These are attachment lifecycle stages, not new employee task status values.
Tool binding and task/review state retain distinct identities and versions.

```mermaid
stateDiagram-v2
    [*] --> Proposed
    Proposed --> Discover: Owner-supplied server/profile and narrowed grants
    Discover --> Qualify: Bounded metadata, namespaced tools and schema digest
    Discover --> Unavailable: Unsupported auth/transport or missing permission
    Qualify --> OwnerReview: Required conformance, role eval and authority checks pass
    Qualify --> Unavailable: Required check or judge nonpassing or unavailable
    OwnerReview --> Enabled: Authenticated exact-profile enrollment
    OwnerReview --> Proposed: Changes requested, new profile revision
    Enabled --> Use: Current task/tool/source rights, limits and required qualification
    Use --> Enabled: Bounded result and provenance retained, no extra authority
    Use --> Paused: Exact HITL needed or uncertain external effect
    Paused --> Use: Current verified action authority or reconciled safe continuation
    Paused --> Unavailable: Rejected, cancelled, expired or unqualified action
    Enabled --> Requalify: Tool schema, server/config or required profile changes
    Use --> Requalify: Relevant revision changes during a run
    Requalify --> Qualify: New evidence and current permitted scope
    Enabled --> Disabled: Owner disables or rights are revoked
    Use --> Disabled: Revocation stops affected dispatch
    Disabled --> Proposed: Fresh enrollment, never inherited approval
    Unavailable --> Proposed: Corrected configuration or qualified adapter
    Disabled --> [*]: Owner removes binding
```

A required unavailable capability blocks its dependent work. An optional failed
attachment can leave unrelated work eligible with explicit degraded status.
The host emits scoped capability/review/blocker/outcome signals; Chief of Staff
reconciles authoritative current state and explains the impact to the owner.
No blanket access, hidden fallback credential, silent alternate tool or repeated
uncertain protected effect is permitted.

## Tracking and milestones

The shared loader is built once in milestone 08. Each role adopts it in its own
existing hardening milestone after service-host adoption and before final role
acceptance. The end-to-end Chief of Staff qualification follows base coordination
and opted-in signal integration in milestone 23. No new implementation branch is
started by this documentation work.

| Work | Issue | Milestone |
| --- | --- | --- |
| Shared harness mechanism | [#995](https://github.com/ryemyster/ShaleYeah/issues/995) | 08 - Geologist (reference agent + shared foundations) |
| Geologist | [#996](https://github.com/ryemyster/ShaleYeah/issues/996) | 08 - Geologist (reference agent + shared foundations) |
| Reservoir Engineer | [#997](https://github.com/ryemyster/ShaleYeah/issues/997) | 09 - Reservoir Engineer |
| Economist | [#998](https://github.com/ryemyster/ShaleYeah/issues/998) | 10 - Economist |
| Risk Analyst | [#999](https://github.com/ryemyster/ShaleYeah/issues/999) | 11 - Risk Analyst |
| Title Analyst | [#1000](https://github.com/ryemyster/ShaleYeah/issues/1000) | 12 - Title Analyst |
| Legal Analyst | [#1001](https://github.com/ryemyster/ShaleYeah/issues/1001) | 13 - Legal Analyst |
| Market Analyst | [#1002](https://github.com/ryemyster/ShaleYeah/issues/1002) | 14 - Market Analyst |
| Drilling Engineer | [#1003](https://github.com/ryemyster/ShaleYeah/issues/1003) | 15 - Drilling Engineer |
| Development Planner | [#1004](https://github.com/ryemyster/ShaleYeah/issues/1004) | 16 - Development Planner |
| Infrastructure Planner | [#1005](https://github.com/ryemyster/ShaleYeah/issues/1005) | 17 - Infrastructure Planner |
| Research Analyst | [#1006](https://github.com/ryemyster/ShaleYeah/issues/1006) | 18 - Research Analyst |
| Quality Assurance | [#1007](https://github.com/ryemyster/ShaleYeah/issues/1007) | 19 - Quality Assurance |
| Reporter | [#1008](https://github.com/ryemyster/ShaleYeah/issues/1008) | 20 - Reporter |
| Investment Chair | [#1009](https://github.com/ryemyster/ShaleYeah/issues/1009) | 21 - Investment Chair |
| Chief of Staff / end-to-end | [#1010](https://github.com/ryemyster/ShaleYeah/issues/1010) | 23 - Autonomous Fleet |

The [roadmap epic #812](https://github.com/ryemyster/ShaleYeah/issues/812) and
hardening parents link these additions. They preserve the existing agent-by-agent
order; a role issue consumes the shared mechanism rather than rebuilding it.
