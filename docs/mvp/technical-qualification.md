# Standalone technical qualification

Issue [#693](https://github.com/ryemyster/ShaleYeah/issues/693) qualifies the
assembled standalone refactor. The acceptance record is the report from the
actual tested commit and Actions run. This runbook defines the checks; it does
not assert that its own commit has passed them.

The operating mode for this slice is **shared contract/process only**. Each
employee retains its existing role architecture and human-review boundary.
The harness uses the existing evaluators, profiles, frozen labels and source
adapters. It adds execution and evidence admission controls.

## Required evidence

| Requirement | Executed evidence and acceptance rule |
| --- | --- |
| Fourteen standalone employees and MCPs | All fourteen actual owning jobs succeed on the candidate; complete native/MCP suites, existing isolation and configured qualification remain required |
| Independent distributions | Existing clean-source, npm archive, Python wheel and installed-client controls; the executing employee and MCP come from their declared installed artifacts |
| Real installed HTTP | Each packaged `examples/local-http.mjs` runs with its actual private configuration, ordinary credential and owner policy; anonymous denial and authenticated generic discovery precede native work |
| Native work and providers | Gemini and Anthropic fixture transports are injected into model adapters; actual MCP results supply the employee's work and existing role graders remain authoritative |
| Review and restart | The enrolled human CLI reviews the exact packet and installed qualification; independent server/employee restarts precede protected continuation; current source revocation blocks reuse |
| Context and data rights | Native/shared context tests cover scope, source identity, current grants, retention, byte/item/token limits and reviewed handoff; role source tests cover authorized and denied data hooks |
| Configurable evaluation | Existing profile, dataset, policy, judge and regression controls remain in the owning suites; changing a score does not grant human authority |
| Mandatory compositions | C1-C5 and all 27 applicable scenarios require executed cases and installed observations; specification/validator success alone cannot establish a composition |
| Runtime retirement | The accepted SDK 0.4 removal and archive/build regression controls remain required; agent package guards reject displaced npm/TypeScript authoring surfaces |
| Required repairs and security | Candidate ancestry includes #757, #754 and #800; actual CI, CodeQL analyses/findings and secret-detection results are inspected before merged acceptance |
| Exact identity | Source/tested SHA, run/attempt, actual job/artifact IDs and digests, profile bytes, employee locks and distribution/production-lock hashes bind the reports |
| Failure handling | Missing, failed, skipped-required, stale, duplicate, foreign, mocked-HTTP or infrastructure-only evidence cannot establish full qualification |

The final `PR checks` job publishes
`technical-qualification-<run>-<attempt>`, containing JSON and Markdown. Its
`fullQualification` field is true only for a fresh fourteen-role candidate with
all required composition evidence. A selective PR can pass its selected checks
while explicitly leaving full qualification unestablished. Develop/main pushes
and manual full CI runs retain all roles.

The maintainer approved #810's bounded denial-audit repair within this
qualification PR. Thirteen packaged launchers now use the existing `blocked`
event status and `errorCode: access_denied` shape. Their real HTTP journeys must
verify normal 401/403 denials and required-sink 503 behavior; no event schema,
authentication scope or human-review boundary is expanded.

## Role and supported-mode matrix

Every row retains its owning source, archive, wheel, native and generic-client
checks. Installed HTTP observations are separate from the baseline tests and
from deployment claims.
The thirteen event-based launcher journeys also make their own audit journal
temporarily unavailable and require HTTP 503, then restore the journal. A valid
401 denial must include a valid blocked audit event; required audit failure
must still prevent access.

| Employee | Independent MCP | Installed HTTP receipt |
| --- | --- | --- |
| Geologist | Geowiz | `geologist-installed-http.json` |
| Reporter | Reporter | `reporter-installed-http.json` |
| Economist | Econobot | `economist-installed-http.json` |
| Quality Assurance | QA | `qa-installed-http.json` |
| Reservoir Engineer | Curve-smith | `reservoir-installed-http.json` |
| Risk Analyst | Risk Analysis | `risk-installed-http.json` |
| Legal Analyst | Legal | `legal-installed-http.json` |
| Market Analyst | Market | `market-installed-http.json` |
| Title Analyst | Title | `title-installed-http.json` |
| Drilling Engineer | Drilling | `drilling-installed-http.json` |
| Development Planner | Development | `development-installed-http.json` |
| Research Analyst | Research | `research-installed-http.json` |
| Infrastructure Planner | Infrastructure | `infrastructure-installed-http.json` |
| Investment Chair | Decision | `investment-installed-http.json` |

The catalog records actual tool names and hashes of advertised input/output
schemas; an absent optional output schema is hashed as JSON `null`. The
employee's installed client separately validates the schemas/results of its
mapped tools. Discovery never grants permission to execute a tool.

Econobot retains `calculate_dcf`, `analyze_economics` and
`sensitivity_analysis`. Curve-smith retains `generate_type_curve` and
`calculate_eur`. Their existing generic stdio CLI tests exercise caller-supplied
numerical inputs. The stock role HTTP policies cover the employee workflows;
the harness requires these extra utilities to remain discoverable and verifies
HTTP 403 when that policy does not classify them. A different embedding host
must supply its own explicit scopes and audit policy before serving them over
HTTP. No permissions are widened to make catalog and policy counts match.

Research, Infrastructure and Investment keep their test-only stdio bridge as
the baseline. HTTP fixture mode leaves the installed MCP client's real HTTP
transport untouched and rejects unknown modes or foreign endpoints. Model
fixtures remain separately injected. The authoring driver exports its test
helpers beside the isolated test files; the installed employee/MCP runtime has
no dependency on root test scripts or another employee's source.

Extraction removes Node's internal `NODE_TEST_CONTEXT` from its child
environment. Otherwise, an extraction invoked by `node:test` can cause nested
test commands to exit successfully without executing their files. A regression
control requires an actual child-test side effect, and the installed HTTP
receipt is still mandatory.

## Composition scope

The normative scenarios are in [ADR 0004](../../contracts/docs/0004-composition-conformance.md)
and its [fixture](../../contracts/fixtures/composition-conformance.json).
[The evidence manifest](../../scripts/qualification-composition-cases.json)
maps every applicable scenario to actual named test cases or installed-process
observations. The composer parses captured JUnit results, requires all matching
parameter variants to pass, checks current installed observations and hashes
the evidence files. Missing or skipped required cases remain failures.

| Composition | Qualified fixture boundary |
| --- | --- |
| C1: our employee / our tools | Installed Geologist/Geowiz, actual source/native output, exact enrolled review and restart/continuation; all fourteen owning role journeys remain required separately |
| C2: our employee / external MCP | Installed native Geologist executes the same bounded quality-tool task through an independently implemented MCP fixture with no ShaleYeah imports; actual permitted bytes and result reach the employee. Missing review capability returns `missing_tool` before dispatch |
| C3: external employee / our MCP | A separate installed-contracts/client environment has no ADK. The external fixture admits the trusted workload, reads actual source bytes, produces scoped literal measurements, waits for enrolled review and resumes protected storage across restart |
| C4: employee without paired MCP | Installed native Geologist runs bounded source-provenance work using supplied scoped local input while its paired service is stopped. Only the agent model credential is resolved; absent tool access remains an explicit blocker |
| C5: MCP without our employee | Generic installed clients discover/call tools and exercise denied protected actions without an employee/coordinator or model credential; caller-input numerical utilities retain their separate scope |

The bounded C2 and C4 native probes use the configured Gemini fixture. The
fourteen owning role journeys separately require both Gemini and Anthropic;
that broader provider evidence does not certify every external composition/provider combination.
The external quality fixture advertises its typed output schema and returns
structured content. A dispatcher/client regression control verifies both;
the installed native probe still requires the real tool result to reach the model.

The 27 scenarios include admission/version/capability checks, discovery changes,
structured failures/schemas, incomplete artifacts, input correction, review,
cancellation/deadline/race outcomes, direct bypass, credential separation,
request/context isolation, standalone use, source export rights, evaluation
gates and upgrades. Captured native/client/backend controls supply the shared
boundaries. The external fixture also replays durable cancellation/completion
orderings and rejects late work after confirmed cancellation or an unresolved
deadline. Its deterministic clock uses a 1000 ms task deadline, 200 ms tool
timeout, 100 ms cancellation grace and zero retries. These are fixture values.

Those event-order controls are test fixtures, not a new production employee
service or a guarantee that an arbitrary remote effect can be cancelled.
Actual client/backend cancellation, uncertain-effect, idempotency and database
transaction tests remain required. A socket close cannot prove rollback.

The accepted #722 profile supersedes historical initialize/session wording:
MCP `2026-07-28` uses self-contained requests with separately authenticated
authority. Durable business context/review identity remains independent of a
transport connection. C6-only coordinator handoff belongs to later #676.

## Run and inspect

Use the locked setup in [Getting Started](../GETTING_STARTED.md). Root policy
controls run with `pnpm test:ci`; existing package-local commands retain their
coverage requirements. The reference job also runs the Python composition
parser's negative controls and external-fixture admission/state tests.

From the monorepo root, an owning extraction command has this form:

```sh
node servers/research/scripts/check-extraction.mjs --report /tmp/research-extraction.json
```

Use the corresponding server directory for another role. It builds/installs
the declared distributions and runs the owning HTTP/native journey before
production-only verification completes. `--bundle` retains an empty owned
destination for inspection. Dependency downloads require the normal configured
package registries. No paid provider keys are needed for fixture execution.

The HTTP fixture binds an owned ephemeral loopback port and stops only its own
child processes. A listener permission failure is an execution failure; it is
never a passing control or evidence of a stuck service. Run required HTTP
controls on a permitted host, as the hosted owning jobs do.

CI captures `client.xml`, `native.xml`, `mcp.xml` and `review.xml`, plus the C2,
C3 and C4 installed observations, under `composition-evidence`. The reference
artifact contains those files, `composition-qualification.json` and its HTTP
receipt. Other role artifacts contain their corresponding HTTP receipt.

The final report command is:

```sh
node scripts/ci-technical-qualification.mjs --output "$RUNNER_TEMP/technical-qualification.json"
```

It reads the current impact plan, checkout, Actions run/attempt, actual owning
jobs and artifact metadata, then downloads the exact named current artifacts.
Artifact parent directories may differ; missing/duplicate receipt basenames
fail closed. The command uses the existing read-only Actions token. API and
download failures produce an explicit nonpassing infrastructure report.

Before accepting #693:

1. Review the bounded harness PR and all required PR results at its exact head
   and tested merge revision. Inspect the actual mode/composition reports and
   whole-suite outcomes.
2. Merge through GitHub into `develop`. Wait for that commit's actual **push**
   CI, CodeQL and secret workflows. A different PR run sharing the SHA does not
   substitute for push acceptance.
3. Require `fullQualification: true` at that merged revision, fourteen fresh
   roles, all 27 passing scenarios, current profiles/locks and the required
   repair ancestry. Inspect actual CodeQL findings as well as workflow status.
4. Record the SHA, run/attempt, artifact IDs/digests, observed results and limits
   in #693, then complete it through the shared SDLC CLI.

## Evidence limits and later acceptance

Distribution and lock hashes are computed from files used by the owning
installed runs. The aggregate records GitHub's artifact digests; it does not
download and recompute the original remote npm/wheel archive bytes. Preserve
the earlier production-artifact/lock variance investigation and the actual
per-run hashes; passing semantic tests is not a claim of bit-for-bit artifact
reproducibility across every build environment.

Fixture technical qualification establishes neither live/vendor source rights
nor expert correctness, calibration or professional certification. Named
external runtimes, paid-provider execution and platform-specific deployments
need their own evidence. Existing image receipts retain their recorded scope;
this issue adds no Docker installation, image deliverable or deployment.

Human/operator/domain acceptance and observed manual effort remain #694.
Optional coordination remains #676; promotion to `main` remains #695. This
harness displaces no production code. Existing baseline controls remain
required, and the production runtime removal is the accepted #692 change.
