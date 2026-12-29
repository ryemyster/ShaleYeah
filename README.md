# SHALE YEAH

## Open-source agent OS for oil and gas investment diligence

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Node.js](https://img.shields.io/badge/node.js-%3E%3D26.0.0-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](https://www.typescriptlang.org/)
[![MCP Compatible](https://img.shields.io/badge/MCP-Compatible-purple.svg)](https://modelcontextprotocol.io/)

SHALE YEAH is an open-source, BYOE (Bring Your Own Everything) agent system for oil and gas investment due diligence. The goal is to make high-quality deal review affordable and fast enough for independent operators, small funds, mineral buyers, and technical teams that cannot staff a full enterprise diligence department.

There are [roughly 9,000 independent oil and gas operators](https://www.ipaa.org/independent-producers/) in the US. They run most American wells, but a serious deal review still often means weeks of work across geology, reservoir engineering, economics, title, legal, market, risk, development, drilling, infrastructure, reporting, and final investment review. That pushes meaningful analysis behind enterprise budgets.

SHALE YEAH exists to close that gap: not by replacing human judgment, but by making the data work, technical review, and cross-functional synthesis cheap enough that people spend more time on decisions.

## What This Repo Is Becoming

This repo is a monorepo workspace for independently buildable project units:

- specialist ADK agents
- MCP-compatible tool servers
- an optional orchestrator
- shared contracts, schemas, and runtime helpers
- [configurable employee evaluations](evaluations/README.md) with trusted metrics, portable run reports and [reference qualification gates](evaluations/docs/qualification.md) for CI, release packaging and protected saves
- [Geologist LAS input review](servers/geowiz/docs/LAS_REVIEW.md) with measured observations, explicit calculation assumptions, public parser samples and visible calibration gaps
- [Geologist working context](agents/geologist/docs/WORKING_CONTEXT.md) with native SQLite restart, current-source checks, bounded model input and scoped recovery
- [Geologist human review](servers/geowiz/docs/HUMAN_REVIEW.md) with exact evidence/action inspection, request changes/reject/approve and transactional private save/resume
- [Independent reference packages and containers](docs/reference-packages.md) with clean builds, scoped context/review recovery and required fixture qualification

Each agent, MCP server, and orchestrator is intended to stand alone. The monorepo is the contributor workspace; it is not meant to force a single deployment shape. A user should be able to run one MCP server, one agent, an agent with a third-party MCP, a third-party agent with one of these MCPs, or the full reference system.

## High-Level Architecture

The project is moving toward an ADK-first architecture:

- ADK owns agent reasoning, local development, tool orchestration, and eval workflows.
- MCP servers own deterministic domain tools, parsers, data integrations, and tool contracts.
- The orchestrator is optional and coordinates multi-agent business workflows when useful.
- Runtime deployment stays portable: local, container, VM, Fly.io, Cloud Run, GKE, Agent Runtime, or similar.
- Security, HITL, evals, memory, auditability, and observability are first-class concerns.

Most specialist roles start as stand-alone agents with progressive disclosure. More complex workflows may use hierarchical agents, graph-based orchestration, ambient/event-driven execution, or capability-first routing when the use case justifies it.

## Specialist Areas

The reference fleet covers 14 business concerns:

| Area | Persona | Reference MCP / service |
| --- | --- | --- |
| Geology | Marcus Aurelius Geologicus | `servers/geowiz` |
| Economics | Caesar Augustus Economicus | `servers/econobot` |
| Reservoir engineering | Lucius Technicus Engineer | `servers/curve-smith` |
| Risk | Gaius Probabilis Assessor | `servers/risk-analysis` |
| Legal | Legatus Juridicus | `servers/legal` |
| Market | Mercatus Analyticus | `servers/market` |
| Title | Titulus Verificatus | `servers/title` |
| Development planning | Architectus Developmentus | `servers/development` |
| Drilling | Perforator Maximus | `servers/drilling` |
| Research | Scientius Researchicus | `servers/research` |
| Reporting | Scriptor Reporticus Maximus | `servers/reporter` |
| Quality assurance | Testius Validatus | `servers/qa-server` |
| Infrastructure | Structura Ingenious | `servers/infrastructure` |
| Investment decision | Augustus Decidius Maximus | `servers/decision` |

Each corresponding agent lives under `agents/<role>/` when implemented or migrated.
[Econobot](servers/econobot/README.md) calculates explicit periodic cash flows,
with declared currency, timing, source revisions and unavailable metrics. Its
numerical results remain advisory. The [Economist employee](agents/economist/README.md)
adds its own durable context, configurable actual-output scorecard and exact
human scenario review before private storage. It cannot commit capital.
The [Reporter employee](agents/reporter-agent/README.md) prepares source-linked
private reports with an exact human publication gate and configurable scorecard.
The [Quality Assurance employee](agents/quality-assurance/README.md) runs the approved rules on the permitted data,
and says which rule failed, on which row and with which value, and what could not be checked. A pass is no proof that
the data is right. A command fetches the wells that BSEE publishes, to compare an own list with. It proposes a repair, a
delay or an exception. The data owner, or a policy that the owner wrote, decides, and a failed rule stays failed.

## Start Here

| Topic | Link |
| --- | --- |
| Choose a package, set it up and deliver one issue | [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md) |
| Architecture details | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Bring the next agent to the Geologist's standard | [Agent guide](docs/agent-guide.md) |
| Durable employee contracts and technology boundaries | [ADR 0001](docs/adr/0001-durable-employee-contracts.md) |
| Permitted role data sources, exact-byte provenance and installed adapter hooks | [connectors/README.md](connectors/README.md) |
| Employee record schemas, Python/TypeScript validation and compatibility | [contracts/README.md](contracts/README.md) |
| Follow task, tool, model, evaluation and human-review events | [Employee events](docs/employee-events.md) |
| Employee workflows, data, context, evaluations and human review | [Employee role matrix](docs/employee-role-matrix.md) |
| Current topology and boundaries | [docs/topology.md](docs/topology.md) |
| Proposed topology, per-agent sequences/states, HITL, judges and eval placements | [Workflow diagram set](docs/proposed-topology.md) |
| Bring existing additional MCP servers and select tools per employee | [Proposed MCP attachment mechanism](docs/proposed-mcp-tools.md) |
| Local reference setup and qualified deployment limits | [Deployment support](docs/deployment-support.md) |
| MVP delivery order and acceptance gates | [docs/mvp-release-plan.md](docs/mvp-release-plan.md) |
| Contributing and branch workflow | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Security policy | [SECURITY.md](SECURITY.md) |
| Package-local usage | `agents/*/README.md`, `servers/*/README.md`, `orchestrator/README.md` |

## Project Status

All fourteen employees have a workflow with configured evaluations, persistent context,
protected review and independent package checks.

The Geologist, the Reservoir Engineer, the Economist, the Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee go further. They run as a service that
you can chat with, on any [qualified model](docs/model-providers.md), and read published data. They have
skills, memory, scorecards, lessons from corrections and optional approval policies. The Reporter
gets them [next](docs/mvp-release-plan.md).

**No professional has judged any employee's work yet**, and no real model is qualified. All tests use
made-up model answers. The optional coordinator is a stub.

Curve-smith's [versioned type-curve tools](servers/curve-smith/README.md) use
supplied rate histories or explicit scenarios and report finite modeled volumes.
The [Reservoir Engineer](agents/reservoir-engineer/README.md) binds operator exports, or
published monthly production from Colorado and the US Gulf, to forecast diagnostics,
private context and human review. No engineer has judged its forecasts yet, and it
never certifies reserves.

The [Risk Analyst](agents/risk-analyst/README.md) binds exact register, policy and
joint-scenario exports, and past events such as recorded earthquakes, to assumed
loss/dependence calculations, policy blockers, private context and qualified human
review. Its deterministic fixtures do not establish field probabilities or
professional risk acceptance.

The [Legal Analyst](agents/legal-analyst/README.md) reads exact matter, document
and checklist exports and proposes a cited requirement/exception memo. The
backend computes quote identity, preserves declared applicability and conflicts,
and requires qualified exact human review, or a policy that the owner wrote, before
private recording. A command fetches sections of the Code of Federal Regulations. Citation
validity and fixture qualification do not establish legal clearance or
professional acceptance.

The [Market backend](servers/market/README.md) compares dated benchmark prices with
the operator's realized prices, keeps price scenarios apart from observations, and
leaves missing values missing. A command fetches prices that EIA publishes, such as
what producers of a state were paid on average. The
[Market Analyst](agents/market-analyst/README.md) binds exact mandate, dated series
and commercial assumptions to private context, independent evaluation and a review by
the commercial owner, or a policy that the owner wrote, before private recording. It
predicts no price and approves no price deck. Fixtures establish no commercial accuracy
or licensed-feed entitlement.

The [Title Analyst](agents/title-analyst/README.md) reads exact examination,
instrument and policy exports, preserves distinct record/operating/depth claims,
and proposes a cited ownership/exception packet. Exact supplied arithmetic and
byte citations do not verify complete public records, legal validity or
professional title truth. Installed qualification and separate exact human
review, or a policy that the owner wrote, are required before private recording; no title
clearance follows. Published ownership records, such as BOEM's lease owners, can be shown
beside the instruments. They prove no share.

The [Drilling Engineer](agents/drilling-engineer/README.md) explains supplied well options:
depths with unit and datum, exact totals of quoted lines, days, hazards and offset wells. It never
uses measured depth for a missing true vertical depth, and the total of a quote is not the cost of a
well. A command fetches wells that the federal offshore agency publishes, to compare the offsets with.
Installed qualification and the review of a drilling engineer, or a policy that the owner wrote, come
before private recording. No spud, field work, well control or capital authority follows.

The [Development Planner](agents/development-planner/README.md) builds supplied options into
schedules, in the operator's order of priority and under rigs, permits, budget and horizon. It shows
infeasible options with their reason, calls no plan the best one, and keeps apart what was reported and
what was not. A command fetches the dates of published offshore permits, to compare with. Installed
qualification and the review of the asset owner, or a policy that the owner wrote, come before private
recording. Adopted plans, capital and field authority remain with the operator.

The [Infrastructure Planner](agents/infrastructure-planner/README.md) compares supplied pipeline and
facility capacity with the peak demand, checks which map layers cover the site, and lists quoted costs
and open requirements. Rated capacity never stands for available capacity. A command fetches published
offshore pipelines, as context. Installed qualification and the review of the planning owner, or a
policy that the owner wrote, come before private recording. Routes, construction, permits and capital
remain human decisions.

The [Research Analyst](agents/research-analyst/README.md) says what the permitted documents report about a
question, in exact quotes with publisher and date, and what they do not cover. Many reports never become a
certainty. A command fetches rules and notices of the Federal Register as documents to quote. Installed
qualification and the review of the research owner, or a policy that the owner wrote, come before private
recording. Relevance, conclusions and publication remain human decisions.

The [Investment Chair](agents/investment-chair/README.md) compares supplied metrics, price, costs and
portfolio exposure with a declared mandate, and keeps each specialist's reviewed work with its limits and
dissent. A command fetches the winning bids for offshore leases, as context. Installed qualification and
the review of the investment owner, or a policy that the owner wrote, come before private recording.
Capital, offers, reserves and disclosures remain human decisions.

All fourteen specialist employees now use ADK/Python with installed shared helpers and independently running MCP tools. The old TypeScript employee runtime is gone. TypeScript SDK consumers should read the [migration guide](sdk/MIGRATION.md) before upgrading; the current version is 0.5.0.

Current root commands are workspace conveniences, not permanent architecture constraints. Package-local READMEs and docs are the source of truth for each independently buildable unit.

TypeScript workspace checks do not run every Python employee's tests or live
evaluations. Contributor setup uses the owning package's commands and the
[shared delivery flow](docs/sdlc.md) for Codex, Antigravity and Claude
Code. [Deployment support](docs/deployment-support.md) records which local checks
ran and what still needs qualification.

## License

Apache License 2.0 - 2025 Ryan McDonald. See [LICENSE](LICENSE).

