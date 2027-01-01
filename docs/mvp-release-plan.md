# MVP delivery and acceptance plan

SHALE YEAH helps oil-and-gas professionals review evidence, prepare work products
and make decisions with less manual work. Each specialist agent acts as an
employee with a defined job and a human owner. The human checks inputs, reviews
outputs and approves the decisions that require professional judgment.

This is the committed delivery ledger for the minimum viable product (MVP).
It covers all 14 existing specialists and separately staged MVP follow-up work.
Every row owns one output and one pull request (PR). Completing the plan document in
[#664](https://github.com/ryemyster/ShaleYeah/issues/664) establishes the ledger;
the remaining rows establish working behavior and release evidence.

## Approved delivery boundary

The maintainer approved this phase split on 2026-11-23. The current technical
refactor finishes when all 14 standalone employees use the shared architecture,
the displaced runtime is removed, and the required role and integrated checks
cover the merged result. Research Analyst (#688) and its prerequisite #709 are
merged and verified, as is the bounded HTML repair (#800). Infrastructure (#689) is accepted through PR #805 at `04ad4c8`, with all 18 actual merged CI jobs passing. Investment Chair (#690) is accepted through PR #806 at `d69727b`, with all 18 required actual merged CI jobs passing. Fleet CI (#691) is accepted through PR #807 at `55218ea`, with all 18 actual merged CI jobs passing and fourteen fresh role results. Runtime removal (#692) is accepted through PR #808 at `c54567c`, with all 18 actual merged CI jobs passing. The remaining technical output is #693; its [qualification runbook](mvp/technical-qualification.md) defines the finite mode/evidence matrix and final merged acceptance. Role PRs reuse accepted helpers
and implement only their remaining role-specific gaps.

Final installed HTTP qualification exposed the denial-audit mapping defect in
[#810](https://github.com/ryemyster/ShaleYeah/issues/810). The maintainer approved
its bounded thirteen-launcher repair within #693's existing qualification PR.
This specific amendment preserves serial delivery and all qualification gates.
The candidate must pass valid 401/403 denial audit, required-sink failure and
full installed-role checks before #693 is accepted.

The optional Chief of Staff pilot (#676), human MVP acceptance (#694) and
promotion to main (#695) remain open as later work. They do not block technical
refactor completion. This preserves the distinction between technical fixture
qualification and professional acceptance. Docker installation and new image
packaging are outside the current refactor scope; independent source, wheel and
archive checks remain required.

## Baseline and scope

The initial backlog was checked against GitHub on 2026-10-07: 45 open MVP issues.
This branch began at develop commit
`c1a63e824f0f7d18d491a4304e690f9ed355b9a4`. Sequential delivery prerequisites
[#696](https://github.com/ryemyster/ShaleYeah/issues/696) and
[#698](https://github.com/ryemyster/ShaleYeah/issues/698) are closed and merged
through [#697](https://github.com/ryemyster/ShaleYeah/pull/697) and
[#699](https://github.com/ryemyster/ShaleYeah/pull/699), with their merge checks
verified. Existing package tests and migrations provide starting evidence;
professional workflow acceptance is still required.

The MVP keeps a monorepo containing independently usable agent and tool-server
packages. Google's Agent Development Kit (ADK), using Python, is the primary
agent authoring surface. Model Context Protocol (MCP) servers expose bounded
tools and may use TypeScript. Domain calculations, parsers and useful tool logic
are retained where their behavior can be verified. New behavior replaces its
displaced source, prompts, fixtures, commands and documentation in the owning PR.

An employee's durable boundary is its job charter, task, evidence, work product,
context manifest, review decision and evaluation result. Models, ADK or other
runtimes, MCP clients, storage, retrieval and deployment are replaceable adapters.
[ADR 0001](adr/0001-durable-employee-contracts.md), owned by
[#567](https://github.com/ryemyster/ShaleYeah/issues/567), records the architecture
decision and transferred #569 operating-mode scope. #568 publishes exact schemas
and bindings; #572 specifies required protocol/composition profiles. Roman names
remain display identities alongside explicit role and capability IDs.

The plan includes role-specific data hooks, configurable evaluations, persistent
working context, human review and restart-safe continuation. The later optional
Chief of Staff pilot coordinates Geologist and Research Analyst in one diligence
workflow;
every specialist also works independently. The [#675 charter](chief-of-staff-role.md)
specifies decision rights and keeps Investment Chair distinct for advisory
investment synthesis; trusted implementation and human acceptance remain pending.

The [employee role matrix](employee-role-matrix.md), owned by #665, specifies
required and optional inputs, work products, role-local context, source/access
limits, configurable scorecards and human review for all 14 specialists plus
Chief of Staff. Its four case families per role feed #666/#667 and each adoption
issue. Professional thresholds and actual operator workflow acceptance remain
explicit validation work; documented sources do not certify live connectors.

## Deliver each issue

Follow [sdlc.md](sdlc.md) and [CONTRIBUTING.md](../CONTRIBUTING.md). These commands
run from the repository root and apply to Codex, Antigravity and Claude Code:

1. Confirm the issue is open, its scope is approved and its prerequisites have
   acceptance evidence. Run `pnpm sdlc status`, then
   `pnpm sdlc start <issue-number> <slug>` to branch from freshly fetched develop.
2. For behavior changes, write failing tests or evaluations before implementation.
   For research and documentation, define the evidence checklist before drawing
   conclusions. Implement one output, delete displaced code and update affected
   docs and the changelog. Split newly discovered independent work into another
   issue and add it to this ledger.
3. Run appropriate package checks and review. Push the registered branch and open
   one PR into develop with `Fixes #<issue-number>` and the recorded `SDLC-Base`.
   Wait for passing checks and review before merging.
4. Wait for the merged commit's required CI (continuous integration) checks.
   Verify the issue's acceptance criteria, record evidence and run
   `pnpm sdlc complete <pr-number>`. This updates develop and releases the slot.
5. Start the next issue from that updated develop commit. Two independent issues may
   be active at once, each with its own branch, worktree and PR.

Every accepted row needs its merged PR URL, merge SHA, verification commands and
results, relevant evaluation report, known limitations and deletion outcome.
Record these in the issue and PR. A closed issue without this evidence cannot
satisfy a release gate. Update this ledger in the owning PR when scope,
dependencies, support claims or required repairs change.

The only PR targeting main is the future release in #695, with head develop.
The shared CLI currently supports feature delivery into develop; #695 owns the
release procedure and synchronization. Its acceptance is checked separately.

## Dependency-ordered delivery ledger

Execute top to bottom. Dependencies in a row must be accepted first. A row may
also reference historical research listed below; its closed state supplies
background, not current professional qualification. The order conservatively
finishes shared research and contracts before consumers even when an issue
allows earlier drafting. Additional transport prerequisites on #673 and #674
make the entire reference journey verifiable.

Every row is required for this MVP. Initial delivery state is open for all 45
rows; check GitHub and merged evidence for current status. Outputs and evidence
below are the completion minimums, supplemented by each linked issue's spec.

The inventory in #576 adds five separate repair rows (#708–#712), bringing the
delivery ledger to 50 outputs. Lettered positions preserve the existing row
numbers while placing each repair before its consumer. These are required
missing-evidence/numerical fixes, not additional employee migrations.

QA research in #538 adds [#716](https://github.com/ryemyster/ShaleYeah/issues/716)
at 27a, bringing the plan to 51 outputs. It replaces configuration-
based PASS and estimated coverage with observed rule results before #542;
independent domain algorithm work stays outside that employee migration.

Repeated workspace CLI timeouts during accepted Reporter/QA delivery add
[#744](https://github.com/ryemyster/ShaleYeah/issues/744) at 27b. The current plan
has 52 outputs. This bounded CI reliability repair precedes the next
employee migration and preserves all required behavioral/qualification checks.

The maintainer's [#722](https://github.com/ryemyster/ShaleYeah/issues/722) adds
the explicit MCP 2026-07-28 protocol migration at 27c, bringing the plan to
**53 outputs**. Shared adapters and their protected reference journeys must
qualify before further employee migrations. Earlier 2025-11-25 protocol evidence
remains historical evidence; it does not qualify the new profile.

Economist verification exposed repeated traversal of shared context dependencies.
[#755](https://github.com/ryemyster/ShaleYeah/issues/755) adds a bounded helper
repair immediately after #680, bringing the plan to **54 outputs**. It must pass
fresh source/record authorization, integrity and revocation checks and the full
seven-source employee journeys before further rollout. Existing deadlines,
financial labels and coverage requirements remain in force.

Export review found a checkpoint could expire during a later authority call and
still leave the helper with its question content. Required repair
[#757](https://github.com/ryemyster/ShaleYeah/issues/757) follows #755 and precedes
#712/#681, bringing the plan to **55 outputs**. It binds the captured export roots
and records through the final await while retaining reference-only invalidation,
source-call bounds, rights and retention limits.

The maintainer requested smaller, faster CI (continuous integration) gates in
[#754](https://github.com/ryemyster/ShaleYeah/issues/754). This separate output
follows #757 and precedes #712, bringing the plan to **56 outputs**. It selects
affected PR qualification conservatively, starts workspace feedback earlier and
removes repeated caller setup while retaining full actual merged push/manual
qualification, security scans, coverage and approval boundaries. #691 extends
the mapping for the fleet; #693 still requires the full integrated candidate.

Repeated Legal native qualification failures during #684 delivery add
[#788](https://github.com/ryemyster/ShaleYeah/issues/788) after #684 and before
#685, bringing the plan to **57 outputs**. This bounded repair reduces private
file-read allocation pressure and adds safe child phase/timing diagnostics.
It preserves current reads, snapshot/authority checks, the existing child and
qualification deadlines, coverage floors and actual protected journeys. Exact
PR and merged cold-run evidence must pass before further employee rollout.

Actual merged acceptance of Research #688 found a retained HTML collection
regex denial-of-service issue. [#800](https://github.com/ryemyster/ShaleYeah/issues/800)
follows #688 and precedes #689, bringing the plan to **58 outputs**. It owns the
host utility's parser, killable malformed-input controls and installed-export
checks. Required actual merged checks and CodeQL finding resolution must pass;
the role's passing fixture results do not waive the separate collection defect.

### Foundations and decisions

| Order | Owning issue | Single output | Direct prerequisites | PR base | Acceptance evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | [#664](https://github.com/ryemyster/ShaleYeah/issues/664) | Commit this finite delivery and acceptance ledger | #696, #698 (accepted) | develop | All required issues and roles mapped; dependency order and release/support gates verified |
| 2 | [#567](https://github.com/ryemyster/ShaleYeah/issues/567) | Commit the durable-contract and replaceable-adapter architecture decision | None | develop | Ownership, dependency directions, technology replacement and excluded scope are explicit |
| 3 | [#665](https://github.com/ryemyster/ShaleYeah/issues/665) | Commit a workflow, context, evaluation and data-source matrix for all roles | None | develop | Primary industry sources, inputs/outputs, human decisions, data rights and unresolved gaps for every role |
| 4 | [#568](https://github.com/ryemyster/ShaleYeah/issues/568) | Implement versioned employee, task, work-product, context and review contracts | #567 | develop | Valid and invalid contract cases; version/compatibility behavior; independent consumers |
| 5 | [#571](https://github.com/ryemyster/ShaleYeah/issues/571) | Commit the lifecycle for private employee context and reviewed shared knowledge; include the maintainer-requested SDK JSON-fence regex repair | #567, #568 | develop | Ownership, retention, retrieval budgets, provenance, access rules and reviewed promotion specified; parser behavior/stress tests and CodeQL repair verified |
| 6 | [#573](https://github.com/ryemyster/ShaleYeah/issues/573) | Specify authenticated authority and approval bound to the reviewed revision | #567 | develop | [ADR 0003](../contracts/docs/0003-authority-and-review.md) specifies identity/scopes, exact input/product/action binding, secrets, audit/redaction and stale/replayed approval cases; validator examples execute, runtime enforcement remains assigned |
| 7 | [#572](https://github.com/ryemyster/ShaleYeah/issues/572) | Commit BYO-agent and MCP composition conformance requirements | #568, #573 | develop | [ADR 0004](../contracts/docs/0004-composition-conformance.md) transfers #575 pairings, selects pinned MCP profiles and deferred A2A, and defines discovery/artifact/review/cancel/credential acceptance; record cases execute, adapter qualification remains #674/#676 and prerequisites |
| 8 | [#576](https://github.com/ryemyster/ShaleYeah/issues/576) | Commit an actionable keep, cut and replace inventory | None | develop | [Caller-backed ledger](legacy-migration-ledger.md), retained behavior/test limits, deletion owners, existing cleanup guard evidence and replacement/extraction gates |
| 9 | [#578](https://github.com/ryemyster/ShaleYeah/issues/578) | Commit the portable-package and deployment-support matrix | #567 | develop | Each target labeled intended, verified or deferred, with commands, evidence requirements and limits |
| 10 | [#498](https://github.com/ryemyster/ShaleYeah/issues/498) | Align contributor setup with package-local ADK authoring and delivery | #567, #664 | develop | New contributor can follow package-local setup and verification; commands and paths checked |
| 11 | [#538](https://github.com/ryemyster/ShaleYeah/issues/538) | Commit the QA employee charter and data-quality review handoffs | #665, #568 | develop | QA responsibilities, evidence, input-quality cases and human decision boundaries specified |
| 12 | [#675](https://github.com/ryemyster/ShaleYeah/issues/675) | Commit Chief of Staff authority, delegation and context handoffs | #665, #567, #568, #571, #573 | develop | Human owner, permitted decisions, Investment Chair relationship and bounded delegation cases specified |

### Shared implementation and Geologist reference

| Order | Owning issue | Single output | Direct prerequisites | PR base | Acceptance evidence |
| --- | --- | --- | --- | --- | --- |
| 13 | [#668](https://github.com/ryemyster/ShaleYeah/issues/668) | Isolate MCP HTTP sessions and manage their lifecycle | #572 | develop | Separate clients stay isolated; restart, closure and failure do not leak or reuse another session |
| 14 | [#677](https://github.com/ryemyster/ShaleYeah/issues/677) | Preserve MCP schemas and failure results from tool to employee | #568, #572 | develop | Schema-driven validation and structured error results survive the full call path |
| 14a | [#710](https://github.com/ryemyster/ShaleYeah/issues/710) | Preserve zero and unavailable confidence in shared analysis metadata | #576 | develop | Zero/absent/invalid and scale cases; no invented 0.85 score; affected callers and public result compatibility checked |
| 15 | [#678](https://github.com/ryemyster/ShaleYeah/issues/678) | Enforce configured identity and scopes at MCP HTTP entry | #573, #572 | develop | Allowed/denied/missing identity and scope cases; identity reaches audit without exposing secrets |
| 16 | [#679](https://github.com/ryemyster/ShaleYeah/issues/679) | Install a reusable Python MCP client across employee packages | #668, #677, #678, #568 | develop | Isolated installation and transport regressions pass; role wrappers keep typed behavior; displaced copies removed |
| 17 | [#669](https://github.com/ryemyster/ShaleYeah/issues/669) | Configure model providers across the complete Geologist execution path | #568, #573 | develop | Provider switch includes model-assisted server calls; unsupported settings fail clearly; secrets remain outside outputs |
| 18 | [#670](https://github.com/ryemyster/ShaleYeah/issues/670) | Implement role connector contracts and an operator-supplied file adapter | #568, #573 | develop | Provenance/access/availability contracts and valid, missing, denied and malformed file cases |
| 19 | [#666](https://github.com/ryemyster/ShaleYeah/issues/666) | Implement declarative employee evaluation profiles and trusted metrics | #568, #573 | develop | Configuration changes cases/rubrics/thresholds without code; unknown metrics and unsafe config rejected |
| 20 | [#667](https://github.com/ryemyster/ShaleYeah/issues/667) | Run configured evaluations through ADK and emit portable results | #666 | develop | Repeatable fixture runs; metric/judge/profile versions recorded; failures retain actionable evidence |
| 21 | [#574](https://github.com/ryemyster/ShaleYeah/issues/574) | Correlate task, context, evaluation, review and tool events | #568, #573 | develop | One journey can be traced across boundaries; structured export, denial/failure and redaction checks |
| 22 | [#671](https://github.com/ryemyster/ShaleYeah/issues/671) | Make Geowiz inputs, provenance and missing-data behavior explicit | #670, #568 | develop | Realistic good/missing/invalid inputs; assumptions and sources shown; absent evidence does not become a fact |
| 23 | [#672](https://github.com/ryemyster/ShaleYeah/issues/672) | Persist and assemble bounded Geologist working context | #568, #571, #573, #670 | develop | Restart recovery, budget limits, provenance, stale context and employee/customer isolation |
| 24 | [#673](https://github.com/ryemyster/ShaleYeah/issues/673) | Implement Geologist review, revision and restart-safe continuation | #573, #574, #668, #671, #672, #667, #677, #678, #679 | develop | Human review/changes/resume completes; stale or unauthorized approval fails; restart resumes the correct revision |
| 25 | [#577](https://github.com/ryemyster/ShaleYeah/issues/577) | Gate reference releases and runtime changes on configured evaluations | #666, #667, #573, #574 | develop | CI rejects contract, trust and job-quality regressions; #671/#672/#673 cases included before #674 acceptance |
| 26 | [#674](https://github.com/ryemyster/ShaleYeah/issues/674) | Prove Geologist and Geowiz work as isolated packages and containers | #568, #572, #577, #668, #669, #671, #672, #673, #677, #678, #679, #710 | develop | Clean install and container journey with context, provider switch and human review; no hidden monorepo runtime dependency |

### Employee rollout

Each role PR adopts the accepted reference components, its own professional
fixtures and the shared employee acceptance matrix below. It removes displaced
role-local source and documents independent operation. The Geologist reference
uses four separate outputs above; each other role has one bounded adoption PR.
Independent defects discovered during adoption receive their own repair issue.

| Order | Owning issue | Single output | Direct prerequisites | PR base | Acceptance evidence |
| --- | --- | --- | --- | --- | --- |
| 27 | [#541](https://github.com/ryemyster/ShaleYeah/issues/541) | Migrate Reporter to the reference employee contracts | #674, #568, #571, #572, #573, #577, #679 | develop | Reporting fixtures, source-linked work product, human edits/review, isolated operation and TypeScript removal |
| 27a | [#716](https://github.com/ryemyster/ShaleYeah/issues/716) | Replace QA pass estimates with observed rule results | #538, #568, #573, #666, #670, #677, #678, #710, #674 | develop | Eight observed dimensions, sealed profile/source/task authority, immutable recorded reports and 22 configured synthetic cases; standalone archive and non-root Node container receipts required before acceptance; #542 remains separate |
| 27b | [#744](https://github.com/ryemyster/ShaleYeah/issues/744) | Make constrained-runner workspace checks reliable | #716 | develop | Bounded scheduling, full package/control coverage and failure propagation; existing source/human review assertions and deadlines preserved; exact PR and merged push checks pass |
| 27c | [#722](https://github.com/ryemyster/ShaleYeah/issues/722) | Qualify the stateless MCP 2026-07-28 adapter | #744, #674, #541, #716 | develop | Actual HTTP/stdio and independent clients; per-request routing/authority, schemas/errors/cancellation and protected reference journeys; isolated packages/containers and explicit rejection of unsupported legacy protocol |
| 28 | [#542](https://github.com/ryemyster/ShaleYeah/issues/542) | Migrate QA to the reference employee contracts | #674, #538, #716, #744, #722, #568, #571, #572, #573, #577, #679 | develop | Native QA preserves immutable observed failures and actual counts; own source/context/eval records, exact enrolled owner dispositions with installed qualification, external MCP and independent employee/tool source/archive/container checks; displaced TypeScript removed |
| 28a | [#711](https://github.com/ryemyster/ShaleYeah/issues/711) | Qualify explicit Econobot cash-flow calculations and missing-input behavior | #576 | develop | Versioned periodic/currency/source contract, independent NPV/IRR/payback and residual fixtures, non-solution/ambiguity/convergence/zero/missing cases; synthetic success removed; old tool shapes explicitly unsupported until caller adoption |
| 29 | [#680](https://github.com/ryemyster/ShaleYeah/issues/680) | Migrate Economist | #674, #665, #679, #711 | develop | Financial assumptions/calculations reviewed; common employee checks; TypeScript removal |
| 29a | [#755](https://github.com/ryemyster/ShaleYeah/issues/755) | Bound shared context traversal while preserving current authority | #680 | develop | Linear phase bounds, unchanged seven-source journeys, revocation/integrity/restart controls, independent packages/containers and exact PR plus merge push checks |
| 29b | [#757](https://github.com/ryemyster/ShaleYeah/issues/757) | Validate captured context at final export delivery | #755 | develop | Expiry/revision/deletion/integrity changes during awaits are denied; reference-only behavior, retention, seven-source bounds, independent packages/containers and exact PR plus merge push checks pass |
| 29c | [#754](https://github.com/ryemyster/ShaleYeah/issues/754) | Scope PR qualification and shorten CI feedback | #757 | develop | Complete revision-bound impact, conservative dependency selection, selected-result failure controls, separate locked callers, full actual push/manual qualification and exact PR plus merge checks |
| 29d | [#712](https://github.com/ryemyster/ShaleYeah/issues/712) | Replace unsupported type-curve percentile claims with evidence | #576, #755, #757, #754 | develop | Actual fixed-b analog fits or explicit scenarios; finite source/unit/time/horizon/cutoff volumes checked independently, unavailable uncertainty and isolated interpretation; broader old file fitting remains #681 |
| 30 | [#681](https://github.com/ryemyster/ShaleYeah/issues/681) | Migrate Reservoir Engineer | #674, #665, #679, #712, #755, #757 | develop | Exact production/basis/assumptions sources; actual returned forecasts checked against independent synthetic references; current context, qualified human review, independent packages and containers; TypeScript removal |
| 31 | [#682](https://github.com/ryemyster/ShaleYeah/issues/682) | Adopt employee contracts for Risk Analyst | #674, #665, #679 | develop | Exact register/policy/joint-state JSON sources; independent assumed-loss/dependence and severe-risk coverage checks on actual output; retained context, installed qualification, human review/restart and isolated packages/containers; unsupported scores/proxies/sampling and caller-selected writes removed |
| 32 | [#683](https://github.com/ryemyster/ShaleYeah/issues/683) | Adopt employee contracts for Legal Analyst | #674, #665, #679 | develop | Exact matter/corpus/checklist JSON; actual returned citations, declared applicability and question/source/conflict coverage; retained context, installed qualification and enrolled human private-record review/restart; generic/external MCP and isolated packages/containers; source-less defaults/wrappers/evals removed; no legal clearance or professional acceptance claim |
| 32a | [#708](https://github.com/ryemyster/ShaleYeah/issues/708) | Remove fabricated market fallback metrics and false freshness | #576 | develop | Exact EIA/host values, periods and units vs separate reviewed assumptions/unavailability; key-scoped cache and changed-source cases; model narratives cannot populate facts; private exports; no name-derived metrics |
| 33 | [#684](https://github.com/ryemyster/ShaleYeah/issues/684) | Adopt employee contracts for Market Analyst | #674, #665, #679, #708 | develop | Exact mandate/series/assumption sources; independent period/unit/region checks on actual output; retained private context, installed qualification, separate enrolled human review/restart and independent source/archive/wheel/container checks; provisional fictional labels grant no commercial authority |
| 33a | [#788](https://github.com/ryemyster/ShaleYeah/issues/788) | Make native Legal qualification reliable on constrained runners | #684, #754 | develop | Allocation follows actual private content with growth/ownership/snapshot guards intact; safe phase and actual-request telemetry; unchanged native/human bounds and source/review assertions; exact cold PR and merge qualification |
| 34 | [#685](https://github.com/ryemyster/ShaleYeah/issues/685) | Adopt employee contracts for Title Analyst | #674, #665, #679, #788 | develop | Exact supplied instrument arithmetic/citations, scope conflicts and qualified private human review; professional acceptance remains separate |
| 35 | [#686](https://github.com/ryemyster/ShaleYeah/issues/686) | Adopt employee contracts for Drilling Engineer | #674, #665, #679 | develop | Exact supplied well/design/evidence, unit/datum/cost/schedule/hazard/offset checks, retained context and qualified private engineer review; no operational authority |
| 36 | [#687](https://github.com/ryemyster/ShaleYeah/issues/687) | Adopt employee contracts for Development Planner | #674, #665, #679 | develop | Supplied-priority constrained alternatives, dependencies/phases/milestones, exact resource/quote reconciliation, attributed progress and supported deviations; private context, independent qualification and exact owner review |
| 36a | [#709](https://github.com/ryemyster/ShaleYeah/issues/709) | Defer research findings when source evidence is missing | #576 | develop | Exact captured-source quotes/date/hash/UTF-8 witnesses, supported controls, outage/coverage/contradiction cases; no invented defaults or source-count confidence; employee source/review adoption stays #688 |
| 37 | [#688](https://github.com/ryemyster/ShaleYeah/issues/688) | Adopt employee contracts for Research Analyst | #674, #665, #679, #709 | develop | Verified exact UTF-8 citations, source dates/coverage/deduplication/disagreement, current operator-file/snapshot authority, durable context and enrolled private review; 29 provisional frozen cases and native/installed checks; separate host collection repair remains #800 |
| 37a | [#800](https://github.com/ryemyster/ShaleYeah/issues/800) | Bound malformed HTML collection processing | #688 | develop | Killable near-budget malformed-input workers, useful plaintext/entity preservation, installed helper export, unchanged source limits and actual merged CodeQL finding resolution |
| 38 | [#689](https://github.com/ryemyster/ShaleYeah/issues/689) | Adopt employee contracts for Infrastructure Planner | #674, #665, #679, #800 | develop | Supplied capacity/stream/unit, declared CRS/extent/layer coverage, exact quote rounding, source requirements/conflicts, current rights and enrolled private review; 41 provisional cases and native/installed qualification |
| 39 | [#690](https://github.com/ryemyster/ShaleYeah/issues/690) | Adopt employee contracts for Investment Chair | #674, #665, #679 | develop | Evidence-linked investment synthesis and human decision boundary; common employee checks |

### Technical refactor completion

| Order | Owning issue | Single output | Direct prerequisites | PR base | Acceptance evidence |
| --- | --- | --- | --- | --- | --- |
| 40 | [#691](https://github.com/ryemyster/ShaleYeah/issues/691) | Complete configured qualification across all 14 employees | #577, #541, #542, #680–#690, #671, #672, #673, #674, #708–#712, #716, #755, #757, #754, #788, #800 | develop | Audit existing role jobs and fill registration/selection/result gaps; failed role/contract/trust cases block; no new evaluator design or live key required for fixtures |
| 41 | [#692](https://github.com/ryemyster/ShaleYeah/issues/692) | Delete obsolete shared runtime after its last consumer migrates | #576, #541, #542, #680–#690 as required by the actual import graph | develop | Import/export and command audit has no retained caller; obsolete runtime/tests/docs removed; replacement regression checks pass |
| 42 | [#693](https://github.com/ryemyster/ShaleYeah/issues/693) | Qualify the completed standalone refactor on develop | Required technical implementation rows and repairs, #691 and #692 | develop | Exact candidate revision, clean installed-package setup, all 14 role/reference and substitution checks, supported modes and known limitations recorded |

### Geologist and shared foundations (milestone 08)

Epic [#812](https://github.com/ryemyster/ShaleYeah/issues/812) takes the employees one at a time. This milestone builds what every employee
needs and proves it on the Geologist. Other employees adopt each piece in their own milestones.

| Issue | Single output | Where it is described |
| --- | --- | --- |
| [#815](https://github.com/ryemyster/ShaleYeah/issues/815) | One credential resolver for models, tools and sources | [Credentials](credentials.md) |
| [#816](https://github.com/ryemyster/ShaleYeah/issues/816) | Employees run on any qualified model by configuration | [Model providers](model-providers.md) |
| [#817](https://github.com/ryemyster/ShaleYeah/issues/817) | Separate transport, sign-in and format plug-ins | [Connectors](../connectors/README.md) |
| [#819](https://github.com/ryemyster/ShaleYeah/issues/819) | Sources over HTTPS, SFTP and object storage | [Connectors](../connectors/README.md#read-from-a-network-location) |
| [#1023](https://github.com/ryemyster/ShaleYeah/issues/1023) | Current MCP libraries | [HTTP access](../sdk/docs/http-access.md) |
| [#821](https://github.com/ryemyster/ShaleYeah/issues/821) | Talk to an employee over MCP, HTTP or a terminal | [Service](../sdk/employee/docs/SERVICE.md) |
| [#995](https://github.com/ryemyster/ShaleYeah/issues/995) | Attach an owner's own MCP servers | [Tools](../sdk/employee/docs/TOOLS.md) |
| [#996](https://github.com/ryemyster/ShaleYeah/issues/996) | The Geologist uses attached servers | [Geologist](../agents/geologist/README.md) |
| [#1024](https://github.com/ryemyster/ShaleYeah/issues/1024) | Proven OpenAI compatibility | [Model providers](model-providers.md) |
| [#820](https://github.com/ryemyster/ShaleYeah/issues/820) | Skills, loaded when a task needs them | [How the Geologist works](../agents/geologist/docs/HOW_IT_WORKS.md#skills) |
| [#823](https://github.com/ryemyster/ShaleYeah/issues/823) | Memory of findings that a person approved | [Memory](../sdk/employee/docs/MEMORY.md) |
| [#834](https://github.com/ryemyster/ShaleYeah/issues/834) | Scorecards from real work | [Scorecards](../evaluations/docs/scorecards.md) |
| [#826](https://github.com/ryemyster/ShaleYeah/issues/826) | Lessons from a reviewer's corrections | [Learning](../sdk/employee/docs/LEARNING.md) |
| [#831](https://github.com/ryemyster/ShaleYeah/issues/831) | Owner's policies, with decisions that stay with people | [Autonomy](../servers/geowiz/docs/AUTONOMY.md) |
| [#1021](https://github.com/ryemyster/ShaleYeah/issues/1021) | Well logs older than a year | [Data sources](../servers/geowiz/docs/DATA_SOURCES.md) |
| [#852](https://github.com/ryemyster/ShaleYeah/issues/852) | Maps, tables, databases and feeds | [Formats and public data](../servers/geowiz/docs/FORMATS.md) |
| [#1034](https://github.com/ryemyster/ShaleYeah/issues/1034) | Older LAS versions, DLIS, WITSML and SEG-Y | [Formats and public data](../servers/geowiz/docs/FORMATS.md) |
| [#1166](https://github.com/ryemyster/ShaleYeah/issues/1166) | The structure of the later employees, and submission in the model's own words | [Human review](../servers/geowiz/docs/HUMAN_REVIEW.md) |
| [#1176](https://github.com/ryemyster/ShaleYeah/issues/1176) | Checks of what the employee says, measured with a small model | [Results](../agents/geologist/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Tests here use offline stand-ins for models and invented or public data. A live run and a named
geologist or petrophysicist's sign-off are still open in [#853](https://github.com/ryemyster/ShaleYeah/issues/853); passing tests are not
professional acceptance.

### Reservoir Engineer (milestone 09)

The first employee built from the Geologist's pattern.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#1054](https://github.com/ryemyster/ShaleYeah/issues/1054) | One place for the setup code that agents repeated | [Build an employee](../sdk/employee/README.md#build-an-employee) |
| [#854](https://github.com/ryemyster/ShaleYeah/issues/854) | Sources through the shared connector runtime | [Employee inputs](../servers/curve-smith/docs/EMPLOYEE_INPUTS.md) |
| [#855](https://github.com/ryemyster/ShaleYeah/issues/855) | Published monthly production from Colorado and the US Gulf | [Production data](../servers/curve-smith/docs/PRODUCTION_DATA.md) |
| [#856](https://github.com/ryemyster/ShaleYeah/issues/856) | Any qualified model, with managed keys | [Reservoir Engineer](../agents/reservoir-engineer/README.md#choose-your-model) |
| [#857](https://github.com/ryemyster/ShaleYeah/issues/857) | Its own service for chat clients and applications | [Talk to it](../agents/reservoir-engineer/README.md#talk-to-it) |
| [#997](https://github.com/ryemyster/ShaleYeah/issues/997) | The owner's own MCP servers | [Give it more tools](../agents/reservoir-engineer/README.md#give-it-more-tools) |
| [#858](https://github.com/ryemyster/ShaleYeah/issues/858) | Procedures as skills | [How it works](../agents/reservoir-engineer/README.md#how-it-works) |
| [#859](https://github.com/ryemyster/ShaleYeah/issues/859) | Memory of approved forecasts, with [#860](https://github.com/ryemyster/ShaleYeah/issues/860) scorecards and [#861](https://github.com/ryemyster/ShaleYeah/issues/861) lessons | [Remember, learn and be measured](../agents/reservoir-engineer/README.md#let-it-remember-learn-and-be-measured) |
| [#862](https://github.com/ryemyster/ShaleYeah/issues/862) | Owner's policies for private forecasts | [Autonomy](../servers/curve-smith/docs/AUTONOMY.md) |
| [#1068](https://github.com/ryemyster/ShaleYeah/issues/1068) | Decline fits that work on real shale wells | [Calculation](../servers/curve-smith/docs/HOW_IT_WORKS.md) |
| [#1177](https://github.com/ryemyster/ShaleYeah/issues/1177) | Checks of what the employee says, measured with a small model | [Results](../agents/reservoir-engineer/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named reservoir engineer's judgment
([#863](https://github.com/ryemyster/ShaleYeah/issues/863), with this [checklist](../agents/reservoir-engineer/docs/TRIAL.md)), and
a scorecard baseline, which needs real decisions. Canada and the other US basins follow in
[#1069](https://github.com/ryemyster/ShaleYeah/issues/1069).

### Economist (milestone 10)

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#864](https://github.com/ryemyster/ShaleYeah/issues/864) | Sources through the shared connector runtime | [Financial inputs](../servers/econobot/docs/EMPLOYEE_INPUTS.md) |
| [#865](https://github.com/ryemyster/ShaleYeah/issues/865) | Published prices, federal sales and royalties | [Public data](../servers/econobot/docs/PUBLIC_DATA.md) |
| [#866](https://github.com/ryemyster/ShaleYeah/issues/866) | Any qualified model, with managed keys | [Choose your model](../agents/economist/README.md#choose-your-model) |
| [#867](https://github.com/ryemyster/ShaleYeah/issues/867) | Its own service for chat clients and applications | [Talk to it](../agents/economist/README.md#talk-to-it) |
| [#998](https://github.com/ryemyster/ShaleYeah/issues/998) | The owner's own MCP servers | [Give it more tools](../agents/economist/README.md#give-it-more-tools) |
| [#868](https://github.com/ryemyster/ShaleYeah/issues/868) | Procedures as skills | [Economist](../agents/economist/README.md) |
| [#869](https://github.com/ryemyster/ShaleYeah/issues/869) | Memory of approved scenarios, with [#870](https://github.com/ryemyster/ShaleYeah/issues/870) scorecards and [#871](https://github.com/ryemyster/ShaleYeah/issues/871) lessons | [Remember](../agents/economist/README.md#let-it-remember-approved-scenarios) |
| [#872](https://github.com/ryemyster/ShaleYeah/issues/872) | Owner's policies for private scenarios | [Autonomy](../servers/econobot/docs/AUTONOMY.md) |
| [#1178](https://github.com/ryemyster/ShaleYeah/issues/1178) | Checks of what the employee says, measured with a small model | [Results](../agents/economist/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named economist's judgment
([#873](https://github.com/ryemyster/ShaleYeah/issues/873), with this [checklist](../agents/economist/docs/TRIAL.md)),
a first fetch from EIA by the importer itself ([#1112](https://github.com/ryemyster/ShaleYeah/issues/1112)), and a
scorecard baseline, which needs real decisions.

### Risk Analyst (milestone 11)

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#874](https://github.com/ryemyster/ShaleYeah/issues/874) | Sources through the shared connector runtime | [Inputs](../servers/risk-analysis/docs/INPUTS.md) |
| [#875](https://github.com/ryemyster/ShaleYeah/issues/875) | Published tables of past events, such as USGS earthquakes | [Past events](../servers/risk-analysis/docs/PUBLIC_DATA.md) |
| [#876](https://github.com/ryemyster/ShaleYeah/issues/876) | Any qualified model, with managed keys | [Choose your model](../agents/risk-analyst/README.md#choose-your-model) |
| [#877](https://github.com/ryemyster/ShaleYeah/issues/877) | Its own service for chat clients and applications | [Talk to it](../agents/risk-analyst/README.md#talk-to-it) |
| [#999](https://github.com/ryemyster/ShaleYeah/issues/999) | The owner's own MCP servers | [Give it more tools](../agents/risk-analyst/README.md#give-it-more-tools) |
| [#878](https://github.com/ryemyster/ShaleYeah/issues/878) | Procedures as skills | [What it knows how to do](../agents/risk-analyst/README.md#what-it-knows-how-to-do) |
| [#879](https://github.com/ryemyster/ShaleYeah/issues/879) | Memory of approved appraisals, with [#880](https://github.com/ryemyster/ShaleYeah/issues/880) scorecards and [#881](https://github.com/ryemyster/ShaleYeah/issues/881) lessons | [Remember](../agents/risk-analyst/README.md#let-it-remember-approved-appraisals) |
| [#882](https://github.com/ryemyster/ShaleYeah/issues/882) | Owner's policies for private appraisals | [Autonomy](../servers/risk-analysis/docs/AUTONOMY.md) |
| [#1179](https://github.com/ryemyster/ShaleYeah/issues/1179) | Checks of what the employee says, measured with a small model | [Results](../agents/risk-analyst/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named risk owner's judgment
([#883](https://github.com/ryemyster/ShaleYeah/issues/883), with this [checklist](../agents/risk-analyst/docs/TRIAL.md)),
the maintainer's view on the [list of sources](public-data.md#hazards-and-incidents), and a scorecard baseline, which
needs real decisions.

### Title Analyst (milestone 12)

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#884](https://github.com/ryemyster/ShaleYeah/issues/884) | Sources through the shared connector runtime | [Inputs](../servers/title/docs/INPUTS.md) |
| [#885](https://github.com/ryemyster/ShaleYeah/issues/885) | Published ownership records, such as BOEM's lease owners | [Ownership records](../servers/title/docs/PUBLIC_DATA.md) |
| [#886](https://github.com/ryemyster/ShaleYeah/issues/886) | Any qualified model, with managed keys. The server finds every quote | [Choose your model](../agents/title-analyst/README.md#choose-your-model) |
| [#887](https://github.com/ryemyster/ShaleYeah/issues/887) | Its own service for chat clients and applications | [Talk to it](../agents/title-analyst/README.md#talk-to-it) |
| [#1000](https://github.com/ryemyster/ShaleYeah/issues/1000) | The owner's own MCP servers | [Give it more tools](../agents/title-analyst/README.md#give-it-more-tools) |
| [#888](https://github.com/ryemyster/ShaleYeah/issues/888) | Procedures as skills | [What it knows how to do](../agents/title-analyst/README.md#what-it-knows-how-to-do) |
| [#889](https://github.com/ryemyster/ShaleYeah/issues/889) | Memory of approved packets, with [#890](https://github.com/ryemyster/ShaleYeah/issues/890) scorecards and [#891](https://github.com/ryemyster/ShaleYeah/issues/891) lessons | [Remember](../agents/title-analyst/README.md#let-it-remember-approved-packets) |
| [#892](https://github.com/ryemyster/ShaleYeah/issues/892) | Owner's policies for private packets | [Autonomy](../servers/title/docs/AUTONOMY.md) |
| [#1180](https://github.com/ryemyster/ShaleYeah/issues/1180) | Checks of what the employee says, measured with a small model | [Results](../agents/title-analyst/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named land professional's judgment
([#893](https://github.com/ryemyster/ShaleYeah/issues/893), with this [checklist](../agents/title-analyst/docs/TRIAL.md)),
the maintainer's view on the [list of sources](public-data.md#leases-and-ownership), and a scorecard baseline, which
needs real decisions.

### Legal Analyst (milestone 13)

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#894](https://github.com/ryemyster/ShaleYeah/issues/894) | Sources through the shared connector runtime | [Inputs](../servers/legal/docs/INPUTS.md) |
| [#895](https://github.com/ryemyster/ShaleYeah/issues/895) | Sections of the Code of Federal Regulations, with their dates | [Regulations](../servers/legal/docs/PUBLIC_DATA.md) |
| [#896](https://github.com/ryemyster/ShaleYeah/issues/896) | Any qualified model, with managed keys. The server finds every quote | [Choose your model](../agents/legal-analyst/README.md#choose-your-model) |
| [#897](https://github.com/ryemyster/ShaleYeah/issues/897) | Its own service for chat clients and applications | [Talk to it](../agents/legal-analyst/README.md#talk-to-it) |
| [#1001](https://github.com/ryemyster/ShaleYeah/issues/1001) | The owner's own MCP servers | [Give it more tools](../agents/legal-analyst/README.md#give-it-more-tools) |
| [#898](https://github.com/ryemyster/ShaleYeah/issues/898) | Procedures as skills | [What it knows how to do](../agents/legal-analyst/README.md#what-it-knows-how-to-do) |
| [#899](https://github.com/ryemyster/ShaleYeah/issues/899) | Memory of approved memos, with [#900](https://github.com/ryemyster/ShaleYeah/issues/900) scorecards and [#901](https://github.com/ryemyster/ShaleYeah/issues/901) lessons | [Remember](../agents/legal-analyst/README.md#let-it-remember-approved-memos) |
| [#902](https://github.com/ryemyster/ShaleYeah/issues/902) | Owner's policies for private memos | [Autonomy](../servers/legal/docs/AUTONOMY.md) |
| [#1181](https://github.com/ryemyster/ShaleYeah/issues/1181) | Checks of what the employee says, measured with a small model | [Results](../agents/legal-analyst/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named lawyer's judgment
([#903](https://github.com/ryemyster/ShaleYeah/issues/903), with this [checklist](../agents/legal-analyst/docs/TRIAL.md)),
the maintainer's view on the [list of sources](public-data.md#laws-and-rules), and a scorecard baseline, which
needs real decisions.

### Market Analyst (milestone 14)

Started on 25 December 2026.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#904](https://github.com/ryemyster/ShaleYeah/issues/904) | Sources through the shared connector runtime | [Sources](../servers/market/docs/EMPLOYEE_WORKFLOW.md#name-the-three-files) |
| [#905](https://github.com/ryemyster/ShaleYeah/issues/905) | Published prices and heat contents from EIA. The two older tools that read past the shared checks are gone | [Import published prices](../servers/market/docs/PUBLIC_DATA.md) |
| [#906](https://github.com/ryemyster/ShaleYeah/issues/906) | Any qualified model, with managed keys. The employee writes words, and the server calculates every price | [Choose your model](../agents/market-analyst/README.md#choose-your-model) |
| [#907](https://github.com/ryemyster/ShaleYeah/issues/907) | A service for chat clients and applications | [Talk to it](../agents/market-analyst/README.md#talk-to-it) |
| [#1002](https://github.com/ryemyster/ShaleYeah/issues/1002) | MCP servers that the owner attaches | [Give it more tools](../agents/market-analyst/README.md#give-it-more-tools) |
| [#908](https://github.com/ryemyster/ShaleYeah/issues/908) | Three skills, and answers in plain language | [What it knows how to do](../agents/market-analyst/README.md#what-it-knows-how-to-do) |
| [#909](https://github.com/ryemyster/ShaleYeah/issues/909) | Memory of approved packets, off by default | [Let it remember](../agents/market-analyst/README.md#let-it-remember-approved-packets) |
| [#910](https://github.com/ryemyster/ShaleYeah/issues/910) | Scorecards of real decisions | [See how it does](../agents/market-analyst/README.md#see-how-it-does) |
| [#911](https://github.com/ryemyster/ShaleYeah/issues/911) | Lessons from repeated corrections | [Let it learn](../agents/market-analyst/README.md#let-it-learn-from-corrections) |
| [#912](https://github.com/ryemyster/ShaleYeah/issues/912) | Owner's policies for private packets | [Autonomy](../servers/market/docs/AUTONOMY.md) |
| [#1182](https://github.com/ryemyster/ShaleYeah/issues/1182) | Checks of what the employee says, measured with a small model | [Results](../agents/market-analyst/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named commercial owner's judgment
([#913](https://github.com/ryemyster/ShaleYeah/issues/913), with this [checklist](../agents/market-analyst/docs/TRIAL.md)),
the quality issue ([#1182](https://github.com/ryemyster/ShaleYeah/issues/1182)), an import from EIA with a real key
([#1201](https://github.com/ryemyster/ShaleYeah/issues/1201)), and a scorecard baseline, which needs real decisions.

### Drilling Engineer (milestone 15)

Built on 26 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#914](https://github.com/ryemyster/ShaleYeah/issues/914) | Sources through the shared connector runtime | [Sources](../servers/drilling/docs/INPUTS.md#name-the-three-files) |
| [#915](https://github.com/ryemyster/ShaleYeah/issues/915) | Published offshore wells, beside the supplied offsets | [Import](../servers/drilling/docs/PUBLIC_DATA.md) |
| [#916](https://github.com/ryemyster/ShaleYeah/issues/916) | Any qualified model, with managed keys. The employee writes words, and the server finds each quote and calculates every value | [Choose your model](../agents/drilling-engineer/README.md#choose-your-model) |
| [#917](https://github.com/ryemyster/ShaleYeah/issues/917) | A service for chat clients and applications | [Talk to it](../agents/drilling-engineer/README.md#talk-to-it) |
| [#1003](https://github.com/ryemyster/ShaleYeah/issues/1003) | MCP servers that the owner attaches | [Give it more tools](../agents/drilling-engineer/README.md#give-it-more-tools) |
| [#918](https://github.com/ryemyster/ShaleYeah/issues/918) | Three skills, and answers in plain language | [What it knows how to do](../agents/drilling-engineer/README.md#what-it-knows-how-to-do) |
| [#919](https://github.com/ryemyster/ShaleYeah/issues/919) | Memory of approved packets, off by default | [Let it remember](../agents/drilling-engineer/README.md#let-it-remember-approved-packets) |
| [#920](https://github.com/ryemyster/ShaleYeah/issues/920) | Scorecards of real decisions | [See how it does](../agents/drilling-engineer/README.md#see-how-it-does) |
| [#921](https://github.com/ryemyster/ShaleYeah/issues/921) | Lessons from repeated corrections | [Let it learn](../agents/drilling-engineer/README.md#let-it-learn-from-corrections) |
| [#922](https://github.com/ryemyster/ShaleYeah/issues/922) | Owner's policies for private packets | [Autonomy](../servers/drilling/docs/AUTONOMY.md) |
| [#1183](https://github.com/ryemyster/ShaleYeah/issues/1183) | Checks of what the employee says, measured with a small model | [Results](../agents/drilling-engineer/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#923](https://github.com/ryemyster/ShaleYeah/issues/923), with this [checklist](../agents/drilling-engineer/docs/TRIAL.md)), the maintainer's
view on the [list of sources](public-data.md#offshore-wells-plans-and-pipelines), and a scorecard baseline, which needs real decisions.

### Development Planner (milestone 16)

Built on 26 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#924](https://github.com/ryemyster/ShaleYeah/issues/924) | Sources through the shared connector runtime | [Sources](../servers/development/docs/INPUTS.md#name-the-three-files) |
| [#925](https://github.com/ryemyster/ShaleYeah/issues/925) | Published permit dates, beside the supplied permit windows | [Import](../servers/development/docs/PUBLIC_DATA.md) |
| [#926](https://github.com/ryemyster/ShaleYeah/issues/926) | Any qualified model, with managed keys. The employee writes words, and the server finds each quote and calculates every value | [Choose your model](../agents/development-planner/README.md#choose-your-model) |
| [#927](https://github.com/ryemyster/ShaleYeah/issues/927) | A service for chat clients and applications | [Talk to it](../agents/development-planner/README.md#talk-to-it) |
| [#1004](https://github.com/ryemyster/ShaleYeah/issues/1004) | MCP servers that the owner attaches | [Give it more tools](../agents/development-planner/README.md#give-it-more-tools) |
| [#928](https://github.com/ryemyster/ShaleYeah/issues/928) | Three skills, and answers in plain language | [What it knows how to do](../agents/development-planner/README.md#what-it-knows-how-to-do) |
| [#929](https://github.com/ryemyster/ShaleYeah/issues/929) | Memory of approved packets, off by default | [Let it remember](../agents/development-planner/README.md#let-it-remember-approved-packets) |
| [#930](https://github.com/ryemyster/ShaleYeah/issues/930) | Scorecards of real decisions | [See how it does](../agents/development-planner/README.md#see-how-it-does) |
| [#931](https://github.com/ryemyster/ShaleYeah/issues/931) | Lessons from repeated corrections | [Let it learn](../agents/development-planner/README.md#let-it-learn-from-corrections) |
| [#932](https://github.com/ryemyster/ShaleYeah/issues/932) | Owner's policies for private packets | [Autonomy](../servers/development/docs/AUTONOMY.md) |
| [#1184](https://github.com/ryemyster/ShaleYeah/issues/1184) | Checks of what the employee says, measured with a small model | [Results](../agents/development-planner/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#933](https://github.com/ryemyster/ShaleYeah/issues/933), with this [checklist](../agents/development-planner/docs/TRIAL.md)), the maintainer's
view on the [list of sources](public-data.md#offshore-wells-plans-and-pipelines), and a scorecard baseline, which needs real decisions.

### Infrastructure Planner (milestone 17)

Built on 26 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#934](https://github.com/ryemyster/ShaleYeah/issues/934) | Sources through the shared connector runtime | [Sources](../servers/infrastructure/docs/INPUTS.md#name-the-three-files) |
| [#935](https://github.com/ryemyster/ShaleYeah/issues/935) | Published offshore pipelines, as context | [Import](../servers/infrastructure/docs/PUBLIC_DATA.md) |
| [#936](https://github.com/ryemyster/ShaleYeah/issues/936) | Any qualified model, with managed keys. The employee writes words, and the server finds each quote and calculates every value | [Choose your model](../agents/infrastructure-planner/README.md#choose-your-model) |
| [#937](https://github.com/ryemyster/ShaleYeah/issues/937) | A service for chat clients and applications | [Talk to it](../agents/infrastructure-planner/README.md#talk-to-it) |
| [#1005](https://github.com/ryemyster/ShaleYeah/issues/1005) | MCP servers that the owner attaches | [Give it more tools](../agents/infrastructure-planner/README.md#give-it-more-tools) |
| [#938](https://github.com/ryemyster/ShaleYeah/issues/938) | Three skills, and answers in plain language | [What it knows how to do](../agents/infrastructure-planner/README.md#what-it-knows-how-to-do) |
| [#939](https://github.com/ryemyster/ShaleYeah/issues/939) | Memory of approved packets, off by default | [Let it remember](../agents/infrastructure-planner/README.md#let-it-remember-approved-packets) |
| [#940](https://github.com/ryemyster/ShaleYeah/issues/940) | Scorecards of real decisions | [See how it does](../agents/infrastructure-planner/README.md#see-how-it-does) |
| [#941](https://github.com/ryemyster/ShaleYeah/issues/941) | Lessons from repeated corrections | [Let it learn](../agents/infrastructure-planner/README.md#let-it-learn-from-corrections) |
| [#942](https://github.com/ryemyster/ShaleYeah/issues/942) | Owner's policies for private packets | [Autonomy](../servers/infrastructure/docs/AUTONOMY.md) |
| [#1185](https://github.com/ryemyster/ShaleYeah/issues/1185) | Checks of what the employee says, measured with a small model | [Results](../agents/infrastructure-planner/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#943](https://github.com/ryemyster/ShaleYeah/issues/943), with this [checklist](../agents/infrastructure-planner/docs/TRIAL.md)), the maintainer's
view on the [list of sources](public-data.md#offshore-wells-plans-and-pipelines), and a scorecard baseline, which needs real decisions.

### Investment Chair (milestone 21)

Built on 28 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#974](https://github.com/ryemyster/ShaleYeah/issues/974) | Sources through the shared connector runtime | [Sources](../servers/decision/docs/INPUTS.md#name-the-three-files) |
| [#975](https://github.com/ryemyster/ShaleYeah/issues/975) | Winning bids for offshore leases, as context | [Import](../servers/decision/docs/PUBLIC_DATA.md) |
| [#976](https://github.com/ryemyster/ShaleYeah/issues/976) | Any qualified model, with managed keys. The employee writes words, and the server finds each quote and makes every comparison | [Choose your model](../agents/investment-chair/README.md#choose-your-model) |
| [#977](https://github.com/ryemyster/ShaleYeah/issues/977) | A service for chat clients and applications | [Talk to it](../agents/investment-chair/README.md#talk-to-it) |
| [#1009](https://github.com/ryemyster/ShaleYeah/issues/1009) | MCP servers that the owner attaches | [Give it more tools](../agents/investment-chair/README.md#give-it-more-tools) |
| [#978](https://github.com/ryemyster/ShaleYeah/issues/978) | Three skills, and answers in plain language | [What it knows how to do](../agents/investment-chair/README.md#what-it-knows-how-to-do) |
| [#979](https://github.com/ryemyster/ShaleYeah/issues/979) | Memory of approved packets, off by default | [Let it remember](../agents/investment-chair/README.md#let-it-remember-approved-packets) |
| [#980](https://github.com/ryemyster/ShaleYeah/issues/980) | Scorecards of real decisions | [See how it does](../agents/investment-chair/README.md#see-how-it-does) |
| [#981](https://github.com/ryemyster/ShaleYeah/issues/981) | Lessons from repeated corrections | [Let it learn](../agents/investment-chair/README.md#let-it-learn-from-corrections) |
| [#982](https://github.com/ryemyster/ShaleYeah/issues/982) | Owner's policies for private packets | [Autonomy](../servers/decision/docs/AUTONOMY.md) |
| [#1189](https://github.com/ryemyster/ShaleYeah/issues/1189) | Checks of what the employee says, measured with a small model | [Results](../agents/investment-chair/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#983](https://github.com/ryemyster/ShaleYeah/issues/983), with this [checklist](../agents/investment-chair/docs/TRIAL.md)), the maintainer's
view on the [list of sources](public-data.md#offshore-lease-bids), and a scorecard baseline, which needs real decisions.

### Research Analyst (milestone 18)

Built on 28 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#944](https://github.com/ryemyster/ShaleYeah/issues/944) | Sources through the shared connector runtime | [Sources](../servers/research/docs/INPUTS.md#name-the-three-files) |
| [#945](https://github.com/ryemyster/ShaleYeah/issues/945) | Rules and notices of the Federal Register, as documents to quote | [Import](../servers/research/docs/PUBLIC_DATA.md) |
| [#946](https://github.com/ryemyster/ShaleYeah/issues/946) | Any qualified model, with managed keys. The employee writes words, and the server finds each quote and adds dates and coverage | [Choose your model](../agents/research-analyst/README.md#choose-your-model) |
| [#947](https://github.com/ryemyster/ShaleYeah/issues/947) | A service for chat clients and applications | [Talk to it](../agents/research-analyst/README.md#talk-to-it) |
| [#1006](https://github.com/ryemyster/ShaleYeah/issues/1006) | MCP servers that the owner attaches | [Give it more tools](../agents/research-analyst/README.md#give-it-more-tools) |
| [#948](https://github.com/ryemyster/ShaleYeah/issues/948) | Three skills, and answers in plain language | [What it knows how to do](../agents/research-analyst/README.md#what-it-knows-how-to-do) |
| [#949](https://github.com/ryemyster/ShaleYeah/issues/949) | Memory of approved packets, off by default | [Let it remember](../agents/research-analyst/README.md#let-it-remember-approved-packets) |
| [#950](https://github.com/ryemyster/ShaleYeah/issues/950) | Scorecards of real decisions | [See how it does](../agents/research-analyst/README.md#see-how-it-does) |
| [#951](https://github.com/ryemyster/ShaleYeah/issues/951) | Lessons from repeated corrections | [Let it learn](../agents/research-analyst/README.md#let-it-learn-from-corrections) |
| [#952](https://github.com/ryemyster/ShaleYeah/issues/952) | Owner's policies for private packets | [Autonomy](../servers/research/docs/AUTONOMY.md) |
| [#1186](https://github.com/ryemyster/ShaleYeah/issues/1186) | Checks of what the employee says, measured with a small model | [Results](../agents/research-analyst/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#953](https://github.com/ryemyster/ShaleYeah/issues/953), with this [checklist](../agents/research-analyst/docs/TRIAL.md)), the maintainer's
view on the [list of sources](public-data.md#published-documents), and a scorecard baseline, which needs real decisions.

### Quality Assurance (milestone 19)

Built on 28 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#954](https://github.com/ryemyster/ShaleYeah/issues/954) | Sources through the shared connector runtime | [Sources](../servers/qa-server/docs/INPUTS.md#name-the-files) |
| [#955](https://github.com/ryemyster/ShaleYeah/issues/955) | Tables as data, and the wells that BSEE publishes as a reference | [Import](../servers/qa-server/docs/PUBLIC_DATA.md) |
| [#956](https://github.com/ryemyster/ShaleYeah/issues/956) | Any qualified model, with managed keys. The employee writes an action and a reason, and the server adds the result | [Choose your model](../agents/quality-assurance/README.md#choose-your-model) |
| [#957](https://github.com/ryemyster/ShaleYeah/issues/957) | A service for chat clients and applications | [Talk to it](../agents/quality-assurance/README.md#talk-to-it) |
| [#1007](https://github.com/ryemyster/ShaleYeah/issues/1007) | MCP servers that the owner attaches | [Give it more tools](../agents/quality-assurance/README.md#give-it-more-tools) |
| [#958](https://github.com/ryemyster/ShaleYeah/issues/958) | Three skills, and answers in plain language | [What it knows how to do](../agents/quality-assurance/README.md#what-it-knows-how-to-do) |
| [#959](https://github.com/ryemyster/ShaleYeah/issues/959) | Memory of approved dispositions, off by default | [Let it remember](../agents/quality-assurance/README.md#let-it-remember-approved-dispositions) |
| [#960](https://github.com/ryemyster/ShaleYeah/issues/960) | Scorecards of real decisions | [See how it does](../agents/quality-assurance/README.md#see-how-it-does) |
| [#961](https://github.com/ryemyster/ShaleYeah/issues/961) | Lessons from repeated corrections | [Let it learn](../agents/quality-assurance/README.md#let-it-learn-from-corrections) |
| [#962](https://github.com/ryemyster/ShaleYeah/issues/962) | Owner's policies for private dispositions | [Autonomy](../servers/qa-server/docs/AUTONOMY.md) |
| [#1187](https://github.com/ryemyster/ShaleYeah/issues/1187) | Checks of what the employee says, measured with a small model | [Results](../agents/quality-assurance/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a named professional's judgment
([#963](https://github.com/ryemyster/ShaleYeah/issues/963), with this [checklist](../agents/quality-assurance/docs/TRIAL.md)), and a scorecard baseline, which needs real decisions.

### Reporter (milestone 20)

Built on 28 December 2026, with one pull request for all its issues.

| Issue | What it adds | Read more |
| --- | --- | --- |
| [#964](https://github.com/ryemyster/ShaleYeah/issues/964) | Sources through the shared connector runtime | [Sources](../servers/reporter/docs/INPUTS.md#name-the-files) |
| [#965](https://github.com/ryemyster/ShaleYeah/issues/965) | Approved work of any other employee, which its reviewer shares with one command | [Get reviewed work](../servers/reporter/docs/INPUTS.md#get-reviewed-work) |
| [#966](https://github.com/ryemyster/ShaleYeah/issues/966) | Any qualified model, with managed keys. The employee writes a summary, and the server writes every value | [Choose your model](../agents/reporter-agent/README.md#choose-your-model) |
| [#967](https://github.com/ryemyster/ShaleYeah/issues/967) | A service for chat clients and applications | [Talk to it](../agents/reporter-agent/README.md#talk-to-it) |
| [#1008](https://github.com/ryemyster/ShaleYeah/issues/1008) | MCP servers that the owner attaches | [Give it more tools](../agents/reporter-agent/README.md#give-it-more-tools) |
| [#968](https://github.com/ryemyster/ShaleYeah/issues/968) | Three skills, and answers in plain language | [What it knows how to do](../agents/reporter-agent/README.md#what-it-knows-how-to-do) |
| [#969](https://github.com/ryemyster/ShaleYeah/issues/969) | Memory of approved reports, off by default | [Let it remember](../agents/reporter-agent/README.md#let-it-remember-approved-reports) |
| [#970](https://github.com/ryemyster/ShaleYeah/issues/970) | Scorecards of real decisions | [See how it does](../agents/reporter-agent/README.md#see-how-it-does) |
| [#971](https://github.com/ryemyster/ShaleYeah/issues/971) | Lessons from repeated corrections | [Let it learn](../agents/reporter-agent/README.md#let-it-learn-from-corrections) |
| [#972](https://github.com/ryemyster/ShaleYeah/issues/972) | Owner's policies for private reports | [Autonomy](../servers/reporter/docs/AUTONOMY.md) |
| [#1188](https://github.com/ryemyster/ShaleYeah/issues/1188) | Checks of what the employee says, measured with a small model | [Results](../agents/reporter-agent/docs/EVALUATIONS.md#rehearse-it-with-a-model) |

Still open: a live run with a real model and a report owner's judgment
([#973](https://github.com/ryemyster/ShaleYeah/issues/973), with this [checklist](../agents/reporter-agent/docs/TRIAL.md)), and a scorecard baseline, which needs real decisions.

### Later MVP work

These issues remain tracked after the technical refactor. Selecting the optional
coordinator pilot requires its own implementation and acceptance evidence.

| Order | Owning issue | Single output | Direct prerequisites | PR base | Acceptance evidence |
| --- | --- | --- | --- | --- | --- |
| 43 | [#676](https://github.com/ryemyster/ShaleYeah/issues/676) | Optional Geologist/Research Analyst diligence workflow | #675, #674, #568, #571, #572, #573, #574, #577, #688, #679 | develop | Bounded delegation and evidence handoffs; private context stays private; failed/unreviewed outputs cannot authorize action |
| 44 | [#694](https://github.com/ryemyster/ShaleYeah/issues/694) | Record human MVP acceptance on the qualified candidate | #693 and selected later workflows; #676 before any coordinator acceptance claim | develop | Named authorized reviewers, reviewed revisions, job-quality judgments and observed manual effort; blockers repaired and retested |
| 45 | [#695](https://github.com/ryemyster/ShaleYeah/issues/695) | Promote accepted develop to main | Selected MVP scope, #693 and #694 | main (head develop) | Candidate/release relationship verified; human sign-off, checks, release notes and rollback/runbook evidence; post-merge checks pass |

## Complete employee coverage

These are the 14 role packages and their matching tool servers. Historical
research issues were confirmed closed on 2026-10-07. #665 revisits their evidence
and fills gaps before adoption; historical closure does not waive current tests.

| Employee | Package | MCP server | Owning output(s) | Historical research input |
| --- | --- | --- | --- | --- |
| Geologist | `agents/geologist` | `servers/geowiz` | #671, #672, #673, #674 | Reassessed in #665 |
| Reporter | `agents/reporter-agent` | `servers/reporter` | #541 | [#540](https://github.com/ryemyster/ShaleYeah/issues/540) |
| Quality Assurance | `agents/quality-assurance` | `servers/qa-server` | #716, #542 | [Charter from #538](../agents/quality-assurance/docs/ROLE.md) |
| Economist | `agents/economist` | `servers/econobot` | #680 | [#522](https://github.com/ryemyster/ShaleYeah/issues/522) |
| Reservoir Engineer | `agents/reservoir-engineer` | `servers/curve-smith` | #681 | [#520](https://github.com/ryemyster/ShaleYeah/issues/520) |
| Risk Analyst | `agents/risk-analyst` | `servers/risk-analysis` | #682 | [#529](https://github.com/ryemyster/ShaleYeah/issues/529) |
| Legal Analyst | `agents/legal-analyst` | `servers/legal` | #683 | [#524](https://github.com/ryemyster/ShaleYeah/issues/524) |
| Market Analyst | `agents/market-analyst` | `servers/market` | #684 | [#525](https://github.com/ryemyster/ShaleYeah/issues/525) |
| Title Analyst | `agents/title-analyst` | `servers/title` | #685 | [#526](https://github.com/ryemyster/ShaleYeah/issues/526) |
| Drilling Engineer | `agents/drilling-engineer` | `servers/drilling` | #686 | [#537](https://github.com/ryemyster/ShaleYeah/issues/537) |
| Development Planner | `agents/development-planner` | `servers/development` | #687 | [#533](https://github.com/ryemyster/ShaleYeah/issues/533) |
| Research Analyst | `agents/research-analyst` | `servers/research` | #688 | [#536](https://github.com/ryemyster/ShaleYeah/issues/536) |
| Infrastructure Planner | `agents/infrastructure-planner` | `servers/infrastructure` | #689 | [#544](https://github.com/ryemyster/ShaleYeah/issues/544) |
| Investment Chair | `agents/investment-chair` | `servers/decision` | #690 | [#545](https://github.com/ryemyster/ShaleYeah/issues/545) |

The later optional Chief of Staff has [charter #675](chief-of-staff-role.md)
and pilot #676 in `orchestrator/`, with ADK/Python as the preferred authoring
adapter. Its runtime remains unimplemented. It consumes permitted
work products and handoffs rather than all employees' private memory.

## Common employee acceptance matrix

An evaluation (eval) checks whether an employee performs its job correctly. The
shared runner and contracts are common; the professional cases and human
judgments belong to each role. #665 specifies them, #666/#667 provide configurable
execution, and the role PRs supply realistic fixtures.

| Capability | Required evidence | Owning work |
| --- | --- | --- |
| Job and work product | Versioned responsibility, explicit inputs/outputs, units, source references, assumptions and uncertainty; good/missing/invalid input cases | #568, #665, role output |
| Configurable evaluations | Cases, rubrics and thresholds change through validated config; new executable metrics remain trusted code; profile/runtime/model/judge versions recorded | #666, #667, #577, #691 |
| Own context | Persistent task and working state; bounded retrieval; provenance/freshness; private access and reviewed shared promotion; restart/isolation checks | #571, #672, role output |
| Data hooks | Operator files plus a documented connector boundary for public, internal and licensed sources; missing/denied/malformed/stale data and source rights visible | #665, #670, #671, role output |
| Human review | Authenticated reviewer sees evidence and assumptions, revises or rejects, and resumes the correct task; approvals tied to exact revision; stale/replayed decisions rejected | #573, #673, role output |
| Independent operation | Package-local install/run/checks; permitted tool backend; no reliance on coordinator or hidden repo-relative runtime imports; extraction evidence | #572, #679, #674, role output |
| Observable execution | Correlated task/tool/context/eval/review events; failures and denials visible; secrets redacted before logs, exports, artifacts and memory | #573, #574, #678, role output |
| Safe replacement | Same contracts and professional cases pass after supported provider/runtime changes; unsupported capabilities fail explicitly | #567, #572, #669, #674, role output |

Deterministic contract and policy checks judge structural behavior. A domain
expert judges professional correctness. Configured model-based rubric scoring
can supplement those checks; it does not grant authority or replace required
human sign-off. Professional thresholds and cases remain unresolved until the
owning research, eval and role issues specify them.

## Provider and deployment support matrix

Bring your own (BYO) model/key means supplying a model endpoint and credentials.
BYO-agent means replacing an employee implementation or runtime. BYO-data means
using an operator's files or source connectors. BYO-coordinator means composing
employees through an external control plane. Each requires its own conformance
evidence; a model-provider switch does not prove agent-runtime replacement.

The following are delivery targets, not certification claims. At this plan's
baseline, support is unqualified unless evidence from the owning issue proves
the stated mode. #578's [deployment support guide](deployment-support.md) records
bounded local workspace/import/health evidence, planned isolated/container
acceptance and untested optional hosts. #674 supplies reference portability
evidence. Role PRs record their own limits; #693 reconciles technical support.

| Mode | MVP requirement | Current qualification | Evidence owner |
| --- | --- | --- | --- |
| Local package execution | Agent and MCP server install/run independently with fixture checks; orchestration optional | Requires clean isolated verification | #498, #674, role outputs, #693 |
| Container execution | Optional hosting evidence retained from earlier role work | Claims remain limited to recorded role evidence; no new Docker deliverable or local setup is required for this refactor | #578, #674, recorded role evidence |
| BYO model/key | At least two configured provider paths pass with fixture clients across the reference path; exact providers/versions selected in #669 | Fixture conformance pending; paid smoke runs are opt-in and any live-provider claim needs recorded evidence | #669, #674, #693 |
| BYO-agent/runtime | Required composition cases selected in #572 pass with compatible fixtures; external employee replacement is explicitly classified | Conformance pending; no named alternative runtime is certified by selecting ADK | #572, #674, #693 |
| BYO-data | Operator-supplied file adapter works; each role documents public/internal/licensed hooks and source requirements | File/reference verification and role-specific sources pending | #665, #670, #671, role outputs |
| BYO-coordinator | Employees work standalone; a later selected Chief of Staff pilot uses granted authority and work-product handoffs | Deferred from technical refactor completion; external coordinators require declared conformance | #572, #675, #676 |
| VM, Fly.io, Cloud Run, GKE, Agent Runtime or other hosted platforms | Configuration and packaging preserve portability | Platform-specific certification deferred unless added with its own issue and evidence | #578 |
| Commercial connectors, Snowflake, hosted vector services | Keep replaceable interfaces and explicit access requirements | No mandatory service; paid connectors and deployment certification outside initial scope | #665, #670, #578 |

The MVP requires role connector boundaries and source-specific evidence cases,
not purchased access to every commercial dataset. Any source essential to a
role's accepted workflow must be available with rights and tested evidence, or
that workflow stays blocked. An unimplemented connector must be labeled as a
hook with its limits. #665 determines minimum source coverage for each role.

Credentials are resolved from secret references outside prompts and work
products. No fixed cloud, model vendor, vector database or data warehouse is
required by the business contracts. Exact storage/retrieval choices and context
budgets are decisions in #571/#672; protocol versions are tested dependencies
whose upgrades must rerun applicable conformance and role checks.

## Cleanup ownership

#576 commits the [caller-backed inventory](legacy-migration-ledger.md) before broad source deletion. Delete
each role's displaced runtime/adapters in its adoption PR, after replacement
tests pass. #541/#542/#680/#681 replace the four copied TypeScript employee surfaces.
#679 owns duplicated Python transport consolidation. #692 deletes shared custom
runtime infrastructure once the final consumer is removed. An exported API with
no internal caller still needs compatibility and release impact reviewed.

#708/#709 repair unsupported market/research fallbacks; #710 preserves zero and
unavailable confidence; #711/#712 qualify economics/type-curve outputs. They are
separate PRs before the affected role/reference qualification. #577/#691 must
run the existing Python no-npm project-shape guards in shared required checks;
the current TypeScript CI suite does not supply fleet Python qualification.
The [reference qualification gate](../evaluations/docs/qualification.md) now
requires Geologist/Geowiz package/source/review controls and a frozen fixture
baseline in CI and release packaging. This reference evidence does not qualify
the other employees or live/domain performance; #691/#693 retain those gates.

Transport mechanics stay adapter-local. The accepted #722 update replaces
#572's historical MCP 2025-11-25 selection with the pinned 2026-07-28 self-contained
profile. The [technical qualification matrix](mvp/technical-qualification.md)
binds actual current composition evidence. Durable domain context and exact
review identity remain independent of transport connections. Existing moving model aliases must be resolved or
explicitly limited in #669/#577 and role adoption before an accepted release;
the architecture PR does not upgrade runtime dependencies.

Keep verifiable domain calculations, canonical data models, parsers and bounded
tool logic. Large files are split where ownership/testing requires it. Temporary
coexistence must name the retained adapter, its reason and a deletion issue.
Documentation alone does not justify deleting active callers or their trust
checks. Known security findings, including the existing agent-loop regex finding
recorded on #576, must have an explicit remediation/disposition and verification
before qualification in #693.

## MVP entry, exit and release gates

### Entry to implementation

This plan, the shared delivery workflow and an approved issue scope permit
work on the next row. Runtime implementation starts only after its prerequisite
contracts, trust and composition decisions have acceptance evidence. A missing
role, missing required behavior or issue containing unrelated outputs blocks
that work until the gap has an owning issue or the scope is split.

### Technical refactor completion: #693

All required technical implementation rows have merged acceptance evidence. The
integrated develop candidate passes clean setup, isolated package checks, all 14
role scorecards, the human-review reference journey and provider/conformance
checks. The optional coordinator is separately staged. The support matrix is
accurate for that
revision. Security/trust findings and required missing behavior have a recorded
resolution. Capture the exact tested SHA, commands, environment/config/profile
versions, reports, source rights and limitations in the qualification report.

### Later human MVP acceptance: #694

Authorized human/domain reviewers exercise real job scenarios on the qualified
revision. They inspect inputs, sources, assumptions and work products; request
changes; reject or approve the right revision; and resume after interruption.
Record who reviewed what, the actual outcome, remaining limitations and observed
manual effort against the agreed workflow baseline. A promise of time savings
is insufficient. Availability of these reviewers is an execution dependency.

Required defects become separate bounded issues and PRs into develop. Update
this ledger with each repair's owner and prerequisites. Rerun affected checks,
integrated qualification and human acceptance as required before calling the
candidate accepted. Missing evidence, failed job quality, fabricated sources,
cross-employee context leakage or bypassed human authority block acceptance.

### Release to main: #695

Link the complete issue/PR ledger, qualification and human acceptance reports,
support matrix, release notes and rollback/runbook evidence. Verify that the
release candidate matches the accepted behavior and that required checks pass.
Any runtime, config, prompt, eval or dependency change after testing invalidates
the affected evidence until retested. Evidence-only documentation commits must
record their relationship to the tested revision and prove behavior is unchanged;
record the final release SHA rather than silently treating an older SHA as tested.

Only then review and merge the develop-to-main release PR. Check the released
revision and synchronize develop using the release procedure. Record release
version/SHA, checks, acceptance links and limits. Neither merging #664 nor
closing all issues automatically establishes MVP acceptance or enterprise
readiness.

## Decisions still to resolve

| Decision | Owner | Completion requirement |
| --- | --- | --- |
| Exact role workflows, professional thresholds, source availability and rights | #665, #538, role outputs | Cited domain evidence, realistic cases and accountable human reviewers |
| Exact schemas, initial versions/bindings and tested composition profiles under ADR 0001 | #568, #572 | Published schemas and explicit supported/unsupported capability behavior |
| Context storage/retrieval, budgets, retention and reviewed knowledge promotion | #571, #672 | Policy and restart/isolation/staleness evidence |
| Identity, scopes, reviewer enrollment and revision-bound approval | #573, #678, #673 | Trusted enforcement and negative/replay tests |
| Supported provider pairs, runtimes and deploy modes | #669, #572, #578, #674 | Exact versions, commands and qualification limits |
| Chief of Staff authority and separation from Investment Chair | #675, #676, #690 | Investment Chair remains standalone; qualify the distinct coordinator authority in the later pilot before claiming that workflow works |
| Configured scoring thresholds and trusted judge/metric registry | #666, #667, #577, #691 | Versioned profiles and gates; ordinary tuning does not require source edits |
| Required GitHub merge protection | #577, #691 | Required checks and current-base enforcement verified; local hooks alone are insufficient |

These decisions refine this ledger through their owning PRs. Required newly
discovered work is added before readiness is claimed. Broader commercial
connectors, large independent algorithm rewrites, unrestricted coordination and
untested hosted-platform certification remain separate scope.
