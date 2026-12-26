# What CI runs, and when

CI answers one question: do the jobs that this change can affect pass? Quick checks are lint, types
and tests. An end-to-end run also installs the packages outside the checkout, starts containers and
walks through a whole task with a review.

| What changed | What runs besides the workspace checks |
| --- | --- |
| Documents in `docs/`, the root or a shared package | Nothing |
| An employee or its server | That role's quick checks. If its milestone has started also end to end, unless only tests or documents changed |
| Shared code: `sdk`, `contracts`, `connectors`, `evaluations`, and the build settings | The Geologist, end to end. Only tests changed: its quick checks |
| `scripts/`, other workflows, the root `package.json` | Nothing: the workspace job tests them |
| Library versions: `pnpm-lock.yaml`, `pnpm-workspace.yaml` or a shared `uv.lock` | Quick checks of every role, and those of started milestones end to end |
| One agent's own row in `scripts/ci-agents.json` | That agent, end to end |
| `ci.yml`, `reference-qualification.yml`, `scripts/ci-*.mjs`, any other change to the list, `.nvmrc`, unknown files | Quick checks of every role, and those of started milestones end to end |

A change to one employee never runs another. The Geologist stands for the others when shared code
changes, because it uses all of it. The workspace job also builds and type-checks every TypeScript
package. The Python employees have no such check, so a change in the shared employee runtime can break
another role without a sign until the weekly run or that role's next change.

**Every role runs end to end** for a pull request to `main`, once a week, and when somebody starts CI
by hand: `gh workflow run ci.yml --ref develop`. The weekly run is in `weekly.yml`. GitHub starts
it from the copy on `main`, so a change to that file counts after the next merge there.

**A release** starts once, from its `v*` tag. It runs every role job of `reference-qualification.yml` end to end, then
only the suites that none of them ran: the shared packages, all of Geowiz, and the QA server.

**Known vulnerabilities:** the weekly run also checks every locked library of `develop`, npm and Python,
development tools included. Run the same check with `bash scripts/audit-libraries.sh`. To update a
Python library everywhere, change its version where a `pyproject.toml` names it, then run
`git ls-files '*uv.lock' | xargs -n 1 dirname | xargs -n 1 uv lock --upgrade-package <name> --directory`.
The shared employee runtime is locked in all fourteen employees, so they must be updated together.

**The roles that run end to end** have `"endToEnd": true` in `scripts/ci-agents.json`. Change it when a
role's milestone starts: that checks only this role. Until then a fault that only an end-to-end run
finds can stay unnoticed for up to a week.

**The same files are never tested twice.** If an earlier run tested exactly these files for the same
roles, no other job starts. This covers a merge, an edited description, a pull request
after a run by hand, and the same files under a new commit if that run included every role. If the earlier run is still going, the new one waits for its result. `main`
accepts only a run that included every role. If GitHub gives no clear answer, the checks run.

`scripts/ci-impact.mjs` holds these rules, and its run page says what was selected and why.

## What runs for every new change

- **Delivery rules:** for a pull request to develop, the [rules](sdlc.md) come first. If one is broken, nothing else starts.
- **Workspace checks:** build, lint and types of every TypeScript package; the tests of the shared
  packages and of the CI and delivery scripts; and the [maintainability gate](#maintainability-gate).
- **CodeQL and secret detection.**
- **PR checks:** passes when every selected job passed.

GitHub requires `PR checks`, `Geologist and Geowiz qualification`, CodeQL and secret detection before
a merge. A job that the change cannot affect is skipped, and GitHub counts that as passed.

## Where the time goes

Both tables come from one full run each on 26 December 2026. Memory is the highest use of the whole runner during the
step. A runner has 16 GB and four processor cores.

| Full run | Before | After |
| --- | --- | --- |
| From start to end | 1,544 s | 732 s |
| Runner time | 191 min | 157 min |
| Longest job of a role that runs end to end on changes | 1,252 s | 510 s |
| Highest memory in any job | 2.7 GB | 2.8 GB |

**A pull request for one agent** has its result after about 8 minutes, where it was about 16. Three real runs of
[#1218](https://github.com/ryemyster/ShaleYeah/pull/1218), each with a change to one agent only, started no other
agent's job:

| Agent | Start to end | Runner time |
| --- | --- | --- |
| Economist ([51998678094](https://github.com/ryemyster/ShaleYeah/actions/runs/51998678094)) | 388 s | 11.8 min |
| Market Analyst ([51996501273](https://github.com/ryemyster/ShaleYeah/actions/runs/51996501273)) | 485 s | 14.6 min |
| Title Analyst ([51997524628](https://github.com/ryemyster/ShaleYeah/actions/runs/51997524628)) | 530 s | 13.9 min |
| Before: Market Analyst, 25 December ([51891004439](https://github.com/ryemyster/ShaleYeah/actions/runs/51891004439)) | 1,001 s | 18.3 min |

### After #1214, #1052 and #1210

Run [51990793171](https://github.com/ryemyster/ShaleYeah/actions/runs/51990793171). The quick checks and the end-to-end run
are two jobs that start together, so a pull request waits for the longer one.

| Role | Quick checks | Python checks | Server tests | Grading | End to end | Isolation | Containers |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Economist | 246 s | 46 s, 1.7 GB | 155 s, 1.9 GB | 12 s, 1.8 GB | 510 s | 258 s, 2.7 GB | 231 s, 1.5 GB |
| Reservoir Engineer | 200 s | 44 s, 1.9 GB | 119 s, 2.0 GB | 12 s, 1.8 GB | 411 s | 208 s, 2.5 GB | 183 s, 1.9 GB |
| Risk Analyst | 262 s | 54 s, 1.9 GB | 168 s, 1.8 GB | 17 s, 1.4 GB | 416 s | 207 s, 2.5 GB | 185 s, 1.8 GB |
| Legal Analyst | 256 s | 52 s, 2.0 GB | 161 s, 1.9 GB | 14 s, 1.7 GB | 415 s | 201 s, 2.5 GB | 187 s, 1.8 GB |
| Market Analyst | 240 s | 69 s, 1.8 GB | 134 s, 1.9 GB | 13 s, 1.8 GB | 299 s | 151 s, 2.4 GB | 123 s, 1.8 GB |
| Title Analyst | 337 s | 83 s, 1.9 GB | 215 s, 1.9 GB | 16 s, 1.5 GB | 463 s | 229 s, 2.6 GB | 203 s, 1.4 GB |
| Drilling Engineer | 276 s | 75 s, 2.0 GB | 160 s, 2.0 GB | 16 s, 1.4 GB | 257 s | 236 s, 2.0 GB | – |
| Development Planner | 540 s | 211 s, 1.9 GB | 290 s, 1.8 GB | 16 s, 1.4 GB | 705 s | 687 s, 1.8 GB | – |
| Research Analyst | 158 s | 28 s, 1.7 GB | 84 s, 2.0 GB | 11 s, 1.8 GB | 203 s | 173 s, 1.9 GB | – |
| Infrastructure Planner | 244 s | 74 s, 1.8 GB | 139 s, 1.9 GB | 13 s, 1.8 GB | 488 s | 462 s, 1.8 GB | – |
| Investment Chair | 349 s | 109 s, 1.8 GB | 196 s, 1.9 GB | 16 s, 1.5 GB | 484 s | 464 s, 1.9 GB | – |

The Geologist took 412 s, the Reporter 514 s, Quality Assurance 612 s and the workspace job 121 s, with at most 2.8 GB.
The last five roles have the older isolation script, whose parts still run one after the other. They run end to end only
in a full run, and change to the shared script in their own milestones.

**Waiting for a runner:** GitHub runs at most 20 of our jobs at the same time. A full run has 28, so some wait: up to 281 s
here. A pull request for one role has seven, with CodeQL and secret detection, and does not wait unless other runs are
active.

**Containers:** both images are ready after 44 to 77 s, and the rest is two real work sessions with a review. Pulling and
building both images at once saves 4 to 13 s, measured six times on the same runners
([51992472425](https://github.com/ryemyster/ShaleYeah/actions/runs/51992472425)). There is no layer cache: the packages
in the images change with every commit, and the copies would push useful caches out.

**Reliable at the same time:** the isolation check of six roles passed five times in a row each, and found a fault that
was put into each installed package ([51989771633](https://github.com/ryemyster/ShaleYeah/actions/runs/51989771633)).

### Before

Run [51972361098](https://github.com/ryemyster/ShaleYeah/actions/runs/51972361098), with everything in one job.

| Role | Whole job | Python checks | Server tests | Grading | Isolation | Containers |
| --- | --- | --- | --- | --- | --- | --- |
| Quality Assurance | 413 s | 14 s, 1.6 GB | 30 s, 2.5 GB | – | 102 s, 2.3 GB | 227 s, 2.3 GB |
| Geologist | 471 s | 181 s, 2.1 GB | 15 s, 2.0 GB | – | 126 s, 1.8 GB | 117 s, 1.5 GB |
| Reporter | 516 s | 20 s, 1.9 GB | 47 s, 2.2 GB | – | 264 s, 2.1 GB | 157 s, 1.5 GB |
| Economist | 1143 s | 64 s, 2.1 GB | 213 s, 1.9 GB | 16 s, 1.4 GB | 587 s, 1.4 GB | 232 s, 1.4 GB |
| Reservoir Engineer | 924 s | 58 s, 1.9 GB | 157 s, 1.9 GB | 14 s, 1.6 GB | 462 s, 1.5 GB | 200 s, 1.4 GB |
| Risk Analyst | 647 s | 38 s, 2.1 GB | 112 s, 2.1 GB | 13 s, 1.8 GB | 319 s, 1.8 GB | 142 s, 1.5 GB |
| Legal Analyst | 856 s | 52 s, 2.1 GB | 155 s, 1.9 GB | 13 s, 1.8 GB | 433 s, 1.6 GB | 172 s, 1.5 GB |
| Market Analyst | 693 s | 58 s, 1.8 GB | 113 s, 1.9 GB | 11 s, 1.9 GB | 336 s, 1.7 GB | 145 s, 1.5 GB |
| Title Analyst | 1252 s | 93 s, 2.1 GB | 232 s, 1.8 GB | 16 s, 1.4 GB | 659 s, 1.5 GB | 224 s, 1.4 GB |
| Drilling Engineer | 792 s | 76 s, 1.8 GB | 164 s, 2.0 GB | 15 s, 1.4 GB | 508 s, 1.5 GB | – |
| Development Planner | 1501 s | 210 s, 1.9 GB | 292 s, 1.6 GB | 15 s, 1.4 GB | 951 s, 1.5 GB | – |
| Research Analyst | 364 s | 23 s, 1.9 GB | 76 s, 1.9 GB | 12 s, 1.8 GB | 229 s, 1.8 GB | – |
| Infrastructure Planner | 761 s | 82 s, 2.0 GB | 152 s, 1.9 GB | 12 s, 1.6 GB | 483 s, 1.5 GB | – |
| Investment Chair | 944 s | 110 s, 1.9 GB | 192 s, 1.9 GB | 15 s, 1.5 GB | 597 s, 1.6 GB | – |

The workspace job took 169 s with a peak of 2.7 GB. Its uv setup took 32 s of that.

The slow steps used about one of the four cores and never more than 2.7 GB, so a lack of memory did not limit them.

Runners differ: the same Market tests took 113 s in this run and 165 s in
[another](https://github.com/ryemyster/ShaleYeah/actions/runs/51891004439). Compare several runs before
you call a change faster.

### Which test run proves what

The tests of a server run in three places and not in a fourth, decided in #1210. The same faults were put into the
Market server everywhere:

| Fault | Repository | Installed package | Clean source copy |
| --- | --- | --- | --- |
| Broken code | found | found | found |
| A file is missing from the package | – | found | – |
| The code needs a file of the repository | – | found | found |
| The test command itself needs a file of the repository | – | – | found |

- **In the repository:** the current source, with its coverage limit and the traces that are graded
- **On the installed package:** what an operator gets. The employee's tests run on its installed wheel in the same way
- **Again over HTTP, the longest file only:** sign-in, denial, restart and a withdrawn source over a real connection
- **In a clean copy of the source:** only install, build, types and lint. The tests would add the last row of the table, which
  concerns whoever runs our tests and nobody who uses the product

The parts of the isolation check do not need each other, so they run at the same time. Each keeps about one core busy.
Within one server the test files still run one after the other (`--test-concurrency=1`), because slow Python starts used
up their deadlines before (#680).

**Tools and caches.** npm packages come from a cache that `develop` fills. uv has no cache: a pull request could only
fill one for itself, and the packages download in seconds.

**Time limits.** Every job has one, well above its longest run. The first job may take 70 minutes, because it waits up to
an hour for an earlier run of the same files. The tests fail if a job has no limit.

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

## Only locked library versions

The isolation checks install packages outside the workspace, with exactly the versions of `pnpm-lock.yaml`, direct and
indirect (`scripts/locked-npm.mjs`). Before, npm took the newest version of every indirect library. On 26 December 2026
one was published during a run, npm listed it before it could deliver the file, and eleven jobs failed (#1219). A new version now
arrives only through a change to the lock file, for example from Dependabot.

## If a job fails for a reason outside the code

Find the cause first, and note it in the issue. Then run only what failed again:
`gh run rerun <run-id> --failed`.

Installing `uv` can fail this way, because its download gives up after five seconds.
All workflows install it through `.github/actions/install-uv`, which tries a second time.

## Change these rules

```sh
pnpm test:ci
pnpm test:sdlc
```

`actionlint` also checks the workflow files. **For a new employee, add one row** to `scripts/ci-agents.json`. The shared jobs `agent` and
`agent-end-to-end` in `reference-qualification.yml` then run it:

| Field | Meaning |
| --- | --- |
| `unit` | Short name in the CI |
| `name` | Name on the Actions page |
| `agent`, `server` | Its folders in `agents/` and `servers/` |
| `prefix` | Start of the settings of its server tests, such as `MARKET` in `MARKET_TEST_PYTHON` |
| `containers` | Whether it has an image to test |
| `endToEnd` | Whether a change also runs it end to end |
| `job` | Only for the Geologist, the Reporter and Quality Assurance, which have a job of their own |

The tests fail if an agent in the repository has no row, if its job leaves out tests, or if an end-to-end step does not
wait for its role.

Passing CI shows that the software does what its tests describe. It does not show that a geologist
or an economist agrees with an answer. See [technical qualification](mvp/technical-qualification.md) for
what an end-to-end run covers.
