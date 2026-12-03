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
- Contracts/connector isolation and native model-adapter coverage.
- The final protected `PR checks` gate. CodeQL and secret detection retain their
  existing required check identities and sources.

`Workspace checks` starts independently of container qualification. The final
gate waits for both and explicitly checks their results. A failed dependency
cannot silently turn the final gate into an accepted skip.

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
