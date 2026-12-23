# CI selection and required gates

Continuous integration (CI) checks code before a merge and again on the actual
merged commit. A pull request (PR) gets the full workspace checks plus the
employee qualification affected by its changes. Develop/main pushes and manual
CI runs execute the full current suite. Security scans keep their own workflows.

## What always runs

- Issue-template and sequential-delivery checks, including the current issue,
  branch ancestry and PR body on develop PRs.
- CI policy tests and workspace build, lint and type checks. Shared SDK,
  contracts, connector and Geowiz test suites run in the workspace job. Other
  complete MCP suites run once, in their selected required role jobs; suites for
  unselected roles stay in the workspace job. Tests remain serialized there.
- The [maintainability gate](#maintainability-gate): function complexity against each
  package's baseline everywhere; on PRs, baseline/exemption growth and new copy-paste.
- Contracts/connector isolation and native model-adapter coverage.
- The final protected `PR checks` gate. CodeQL and secret detection retain their
  existing required check identities and sources.

`Workspace checks` starts independently of container qualification. The final
gate waits for both and explicitly checks their results. A failed dependency
cannot silently turn the final gate into an accepted skip.

## Maintainability gate

The project rule is that code stays easy to extend: new agents, sources, providers
and formats are added by configuration and small adapters, with no per-package
copies of shared logic. The gate (#984, `scripts/ci-maintainability.mjs`) makes the
measurable parts of that rule enforceable without blocking work on older code.

| Check | Tool and limit | Where the limit lives | When |
| --- | --- | --- | --- |
| TypeScript function complexity | Biome `noExcessiveCognitiveComplexity`, max 15 | each `biome.json` (`info` level, so editors show it) | every CI run |
| Python function size and complexity | Ruff `C901` max 10, `PLR0913` max 5 arguments, `PLR0912` max 12 branches, `PLR0911` max 6 returns, `PLR0915` max 50 statements (Ruff 0.15.21) | each `pyproject.toml` (`[tool.ruff.lint.mccabe]`, `[tool.ruff.lint.pylint]`) | every CI run |
| Explicit `any` | Biome `noExplicitAny` is an error | each `biome.json` | every lint |
| Loosening the gate needs approval | compared with the PR's base branch (full list below): baselines, `any` exemptions, complexity limits, inline suppressions (rule, rule-group or whole-linter `biome-ignore`; bare `# noqa` or `# noqa: C901`/`PLR091x`), lint scope and ignore settings (Biome `files`/`overrides`, Ruff `[tool.ruff*]` tables, `ruff.toml`) and `.jscpd.json` | baseline files, package configs, `.jscpd.json` | PRs |
| New copy-paste | jscpd 5.4.3, blocks of 10+ lines / 70+ tokens, sources only (not tests, scripts or examples) | `.jscpd.json` | PRs |

These limits are the tools' standard defaults, chosen when the gate was introduced
(2026-12-04). A maintainer can change a limit in a package's config; re-record its
baseline in the same PR.

**Baselines.** Each package's `maintainability-baseline.json` lists the functions
that were already over a limit, with their score. A function is identified by file,
rule and name; an anonymous callback is named by what it is assigned or passed to
(for example `test("resumes after restart")` or `sources.withSnapshot(…)`), so moving
code does not change its entry. `check` fails when a function is new to the list or
scores higher than recorded. Lower scores and removed entries always pass; run
`pnpm maintainability:update` to write the smaller baseline. Introducing the gate
recorded 362 existing entries across 35 packages; that first recording is the only
growth accepted without approval.

**Explicit `any` exemptions.** `sdk/src/mcp-server.ts` and `sdk/src/server-factory.ts`
are permanent exemptions (Zod runtime interop, per `CLAUDE.md`). `sdk/tests/model-provider.test.ts`,
`servers/research/tests/employee-packet.test.ts` and
`servers/research/tests/fixtures/export-observations.ts` are a baseline: remove each
override once its file is typed.

**Copy-paste.** jscpd compares the PR with its base branch and reports only clones
the PR adds, naming both copies. Existing duplication (362 clones, mostly per-server
`configuration.ts` and `source-hooks.ts` copies, when the gate was introduced) is
reduced as each employee is hardened. Expected ADK scaffold (`agents/*/app/__init__.py`)
is excluded; repeated agent runtime, evaluation and security logic is not.

**What needs approval.** On a PR, `guard` compares with the base branch and fails on
any of these unless a maintainer approves:

- a baseline entry that is new or has a higher score, including a package's first
  baseline after the gate exists, and a package that no longer has a Biome or Ruff
  configuration (it would leave the gate);
- a new `noExplicitAny` exemption;
- a raised complexity limit, or the complexity rule switched off;
- an added suppression comment: rule, rule-group or whole-linter `biome-ignore`, or
  `# noqa` (bare or naming `C901`/`PLR091x`, any letter case);
- `noExplicitAny` set to anything other than `error` (a warning still passes lint),
  at the top level or in an override;
- a change to what a linter reads or ignores: any `biome.json` setting other than
  the lint rules, `$schema`, `formatter`, `assist` and `any`-only exemptions (for
  example `files`, `linter.includes`, `vcs`, `extends`); the Ruff
  `[tool.ruff*]` tables other than the limit tables; any `ruff.toml` or `.ruff.toml`
  in the package;
- a widened `.jscpd.json` (larger minimum block, more ignores, fewer paths or formats),
  and new copy-paste.

Removing an exemption, removing a baseline entry or lowering a limit is not growth.
Lowering a limit can push existing functions over it, though; recording those new
entries is growth and needs approval like any other.

To approve, a maintainer adds the `maintainability-approved` label to the PR and
re-runs the failed job. The gate reads the label live from GitHub, so a workflow
variable or a re-run without the label cannot approve. Locally, `pnpm maintainability`
compares with `origin/develop`; `update --record` records growth for review.

These checks catch the usual ways to loosen the gate. They are not a substitute for
reviewing configuration changes in the PR; for example, a `.gitignore` entry for a
tracked source file can hide it from Ruff and jscpd.

## Which qualification a PR selects

| Changed unit | Qualification selected in addition to workspace checks |
| --- | --- |
| Geologist or Geowiz | Geologist and Reporter; Reporter also uses Geologist tests and Geowiz |
| Reporter employee or server | Reporter |
| Economist employee or Econobot | Economist |
| Reservoir Engineer employee or Curve-smith | Reservoir Engineer |
| Risk Analyst employee or Risk Analysis | Risk Analyst |
| Legal Analyst employee or Legal MCP | Legal Analyst |
| Market Analyst employee or Market MCP | Market Analyst |
| Title Analyst employee or Title MCP | Title Analyst |
| Drilling Engineer employee or Drilling MCP | Drilling Engineer |
| Development Planner employee or Development MCP | Development Planner |
| Research Analyst employee or Research MCP | Research Analyst |
| Infrastructure Planner employee or Infrastructure MCP | Infrastructure Planner |
| QA employee or QA server | QA |
| Investment Chair employee or Decision MCP | Investment Chair |
| Root README, architecture, contributing or changelog; reviewed CI/SDLC and MVP/legacy ledger docs | Workspace checks |
| Shared SDK, contracts, connectors, evaluations, workflow/CI scripts, root configuration/data or unknown paths | Full qualification |

Only the explicit documentation allowlist receives that exemption. Package-local
docs belong to their package. New Markdown, runtime prompts, skills, policies,
datasets and executable files select their owner or full verification.
Unmapped/new paths select full verification until ownership is defined.

The impact command uses a complete local Git comparison with full checkout
history. Renames include both old and new paths. Missing, invalid, divergent or
oversized comparison information selects full verification; it cannot produce
a partial selection. A mismatch between the checked-out revision and the
declared tested revision fails. Full events never omit qualification.

The `ci-impact-<run>-<attempt>` artifact records the event, base/head/tested
revisions, selected units and reason codes. The version-two record has no
retired generic-caller field. It contains no PR body,
source payload, model output or credentials. It is a selection record; passing
qualification reports remain separate and bind the revision actually tested.

## How results are checked

The reusable reference workflow validates every selected child and its effective
input flags before its aggregate can pass. The final gate validates impact,
workspace, reusable qualification and QA results. Selected work must report
success. Failure, cancellation, missing results and unexpected skips block.
An explicitly unaffected job may be skipped, and extra work that fails also
blocks. Unselected work is never reported as newly qualified.

Reusable workflow defaults select full qualification for all fourteen native
role owners. Effective role flags and result identities must match the exact
version-two plan. The obsolete generic-caller job, driver and SDK ownership-only
tests are removed; actual SDK HTTP/auth/session controls remain required.

The final gate also publishes `ci-results-<run>-<attempt>` with fourteen explicit
rows. It reads actual jobs for the current run attempt and required artifact
metadata through the read-only GitHub Actions API. Each row records selection,
job outcome and link, profile ID/version/hash, agent lock hash, artifact IDs,
links and GitHub-reported digests. The source head and tested checkout revisions
are recorded separately because PR checkouts test a merge commit. Missing,
duplicate, expired, stale or failed required evidence makes the matrix
nonpassing. An API outage produces an explicit infrastructure failure report.
Unaffected roles are labeled as such, without fresh qualification claims.

This is CI result accounting. Existing role evaluators still own detailed
performance judgments and frozen baselines. The matrix neither recomputes
artifact bytes nor establishes expert, live-provider or named human acceptance.
Those limits are included in every report.

`scripts/ci-units.mjs` audits fourteen actual profiles, locks, existing package
shape guards and executable test ownership. The three roles with
`test_package_shape.py` use their existing equivalent guards. Every native job
explicitly runs its complete `tests` directory. Shared runtime/model/config and
unknown changes still select all roles. Version pins, frozen labels, baseline
comparisons and required authority failures remain in the existing role jobs.

The workspace driver discovers packages through pnpm and audits their manifests.
It delegates only the thirteen complete non-Geowiz MCP suites whose owning jobs
are selected and required. It independently reuses the same complete Git selector
so workspace checks can start without waiting for impact. A selected role's
failure cannot be hidden by this delegation: both result gates still require its
actual job to succeed. The final gate also requires the workspace job to publish
the exact same impact plan; differing fallback or delegation plans cannot pass. Geowiz's complete suite stays in workspace because its
role job owns a narrower qualification command. Unknown packages with tests run
in workspace; missing required packages or test commands fail. The optional
orchestrator has no declared test script and is explicitly recorded as not
applicable, without a passing-test claim.

The SDK root discovery script has no basename exclusion list. The old
`mcp-integration.test.ts`, `mcp-server-infrastructure.test.ts` and
`server-signal.test.ts` exclusions had no tracked matches when removed; any
future matching suite runs normally. Missing or empty required test directories
fail. A local sandbox that forbids listeners cannot qualify HTTP tests; those
controls stay enabled for hosted CI.

CI, CodeQL and secret detection supersede older events for the same PR. Push
keys include the workflow, event, ref and exact SHA and do not cancel in-progress
runs. This preserves distinct queued merged revisions as well as running ones.

The currently adopted employees keep their frozen evaluations, native provider
journeys, source/review/restart controls, coverage floors and archive/wheel checks.
Earlier role jobs also include their separate non-root container journeys;
Title, Drilling, Development, Research, Infrastructure and Investment qualification use independent packages. Technical package/fixture checks do not establish professional qualification.

### If a job fails for a reason outside the code

Re-run the whole run (`gh run rerun <run-id>`), not only its failed jobs. The final
check accepts only jobs from the same attempt, so a partial re-run stays red even when
every job in it passes. Find the cause first, and note it in the issue.

## Test and extend the policy

From the repository root with Node 22 or newer and locked workspace dependencies:

```sh
pnpm test:ci
pnpm test:sdlc
```

The first command tests impact decisions with real temporary Git histories,
result-gate failures, actual Actions result/artifact collection, complete native
role ownership, workspace delegation and required test discovery. It requires
90% CI-script line coverage. The second verifies the shared issue/branch/merge delivery flow.
Neither replaces package-local checks, full hosted qualification or review.
Actions YAML can also be checked with `actionlint` before pushing a change.

When adopting another employee, add its owning checks, dependency mapping,
workflow inputs, default full behavior and aggregate-result expectations in the
same PR. Add controls for its own paths and dependents. Unknown impact stays
full, and an unmapped result cannot become success. The fleet gate and final
candidate must still prove every adopted employee at the actual revision.

SDLC completion still requires successful actual merged push runs for CI,
CodeQL and secret detection. No earlier artifact substitutes for those runs.
Fixture qualification does not grant human business approval or MVP acceptance.

## Installed-mode and composition evidence

The final gate also runs `scripts/ci-technical-qualification.mjs`. It admits the
owning installed HTTP receipts and the reference composition report against the
same actual run/attempt, source/tested revision, profiles, locks and artifacts.
The installed receipts include actual generic catalogs/schema hashes, anonymous
denial, native work, exact enrolled review, restart/continuation and source
revocation. Caller-input numerical utilities retain their separate stock-policy
denials and generic stdio controls.

The reference job captures executed client/native/MCP/review cases and installed
external/standalone observations for all 27 mandatory C1-C5 scenarios. A missing,
skipped-required, stale, duplicate, failed or mocked-HTTP receipt blocks the gate.
Artifact report discovery handles actual upload directory layouts and rejects
ambiguous basenames. API/download failures remain infrastructure failures.

`technical-qualification-<run>-<attempt>` contains JSON and Markdown. Full
qualification requires all fourteen roles freshly selected and passed plus the
complete composition evidence. A selective PR can pass its selected checks with
`fullQualification: false`; it cannot establish whole-candidate acceptance.
See the [runbook and support limits](mvp/technical-qualification.md). Existing
security workflows, frozen evaluators and separate human acceptance remain required.
