# Employee runtime helpers

This Python package provides reusable state, provider and native ADK adapters for
independent SHALE YEAH employees. It imports no employee brain or matching tool
server. Each role supplies its own agent factory, source/review authority,
credential resolver and MCP endpoint.

The declared MCP client 0.3.0 pins the stateless 2026-07-28 profile. Connection
changes preserve scoped employee context and exact human-review records;
transport metadata or interrupted tool calls cannot create approval.

`context.ContextCatalog` stores private scoped tasks, evidence, drafts and pending
review references. Current authority is checked before reading or writing;
restoration preserves retention and cannot resurrect newly denied source data.
Changed checkpoints bind their previous revision so completing a review can
return to the same task state without reactivating an older record. Repeating
the current state is idempotent and still requires current write authority.

Shared dependencies are checked once per authorization phase. Each distinct
record-to-source binding still calls the current source authority. After token
counting, at model/history delivery and across writes, content checks, review,
restart and export, a new phase performs fresh checks. No source permission
receipt is cached across these boundaries. Before a phase finishes, the helper
rechecks local revisions, deletion, expiry and body integrity so changes during
an asynchronous source check cannot hide behind a previously visited record.

Exports keep the captured task, raw checkpoint and selected record metadata
bound through the final authority callback. If a checkpoint expires, changes,
is deleted or becomes corrupt during that wait, its raw content is denied.
The final local checks run after the last awaited grant. A checkpoint already
marked invalid retains only its permitted reference projection, with questions
removed. Restoring a valid export cannot extend its declared retention.

For `V` reachable records, `E` dependency edges and `B` record-to-source bindings,
one phase takes `O(V + E + B)` traversal work and at most `B` source checks.
Assembly uses two phases, before and after token counting; dispatch/history use
one. Selection records use a fresh dispatch phase and a write phase. Export
checks its snapshot and selected records and obtains source retention receipts,
for at most three binding passes. An installed content guard adds a fresh write
phase after that callback. These limits preserve every source and permission
boundary; they do not change financial or professional evaluation standards.

The seven-source regression uses four shared work layers, with two records per
layer (15 source/work records in total). Public API source-call counts are:

| Operation | Before phase traversal | With phase traversal |
| --- | ---: | ---: |
| Assemble, including the check after token counting | 2,324 | 126 |
| Authorize model dispatch | 1,162 | 63 |
| Record the selected context | 1,897 | 126 |
| Export permitted context | 1,960 | 189 |

These are deterministic authority-call counts, not model quality or HTTP timing
measurements. The owning tests also compare parallel chains and a deeper chain,
retain all seven sources, and test revocation and record changes between phases.

`models.ConfiguredModel` runs one trusted profile with budgets, deadlines and secret
checks. `model_profiles` defines which models and endpoints are allowed,
`model_adapters` has one adapter per provider family, `model_conformance` tests tool
calling, and `model_qualification` blocks an unproven model. To add a provider, add its
host rule and one adapter; see [bring your own model](../../docs/model-providers.md).
`credentials` resolves owner-scoped `file:`, `secret:` and `identity:` references
for models and MCP bearer tokens; see [credentials](../../docs/credentials.md).
`events.EmployeeEvents` emits correlated metadata with exact record bindings.
`native.EmployeeRuntime` uses ADK's runner and durable session service.

An ADK role factory must disable implicit old conversation contents and bind
the supplied context selection, tool capture and sealed dispatch callbacks.
The runtime rejects incomplete factories before model dispatch. The host owns
the role, endpoint, identity and policy; model text cannot change them. Each
employee scans its own credentials and rejects configured credential references.
Remote tool/judge keys stay with their respective actors.

## Build an employee

A role package holds what is about its role. `agent` and `service.launcher` do the rest:

| Use | It gives the role |
| --- | --- |
| `build_agent(config, runtime, name=, instruction=, tools=)` | An ADK agent on its configured model, with the limit, context and event hooks in place. The limit is checked first. A role can add hooks, and cannot remove or replace these |
| `EmployeeRole` | One declaration: names, evaluation, tool server, review client and the rule for attached tools |
| `EmployeeRole.configured_agent()` | The `root_agent` that `agents-cli` loads |
| `EvidenceTools` | `RoleTools` for a server that finds quotes in documents. It has the form of an answer with its quotes, and refuses a field that it does not know |
| `RoleTools` | The base of a role's tools: calls to its server, submission of the server's own draft, the state of a review and a save. The role adds its tools and the words that a model reads |
| `RoleRuntime` | `EmployeeRuntime` for that role, with optional memory and attached tools |
| `launch(runtime)` | The [service](docs/SERVICE.md) |

`settings="GEOLOGIST"` makes the host's files `GEOLOGIST_MODEL_CONFIG_FILE`, and likewise `EVENT`,
`CREDENTIAL`, `SERVICE`, `TOOLS` and `MEMORY`. If tasks of the role name their inputs, `source_tool` is the
server's tool that confirms one. `server="GEOWIZ"` names the tool server's variables, such as
`GEOWIZ_MCP_ACCESS_TOKEN_REF`. A missing, unsafe or ambiguous setting stops startup.

The [Geologist](../../agents/geologist/app/agent.py) is the example.

## Talk to an employee

`service` lets people reach an employee from any MCP chat client or over HTTP, with sign-in,
conversation memory, live progress, cancellation and restart. It can show review requests but
cannot approve or save. See [talk to an employee](docs/SERVICE.md).

`EmployeeRuntime.run` is one stand-alone turn. `EmployeeRuntime.converse` also keeps the
exchange as a task-scoped context record (`turn`), so a later turn can use it within the same
budget. A turn depends on the records that its answer used, and is gone when they are.
Conversation records are never exported.

## Attach more MCP servers

`tool_bindings.load_employee_tool_bindings` lets an owner attach MCP servers that they already
run, by configuration. Each tool is approved by digest, for reading only, and its results are
untrusted observations. The runtime checks the attachments before every turn, so a missing
required tool stops the turn. See [attach your own MCP servers](docs/TOOLS.md).

## Give an employee skills

`skills.load_employee_skills` loads a role's procedures from its installed package, in the open
Agent Skills format. The model sees what each skill is for and reads one only when a task needs
it. A skill is text: it cannot run code, add tools or grant authority, and one that differs from
its lock file stops startup. See [give an employee skills](docs/SKILLS.md).

## Remember approved work

`memory.load_employee_memory` opens what one employee remembers across tasks: findings that a
reviewer approved and chose to keep. `ContextCatalog.use_memory` lets a task recall them, within
the same budget and source checks as its own evidence. The employee cannot add or change a
memory. See [let an employee remember approved work](docs/MEMORY.md).

## Learn from corrections

`learning` turns corrections that repeat into proposals for the reviewer. Approved ones become
advice in the employee's memory, and can become a skill edit that must score as well as the text
it replaces. See [let an employee learn from corrections](docs/LEARNING.md).

## Keep production scorecards

The service records which model and skills each turn used. `scorecards.ScorecardStore` joins that
with the review system's decisions, privately and without content, and its command shows trends,
alerts and gate results. See [scorecards](../../evaluations/docs/scorecards.md).

## Install and test

From this directory in the authoring workspace:

```sh
uv sync --locked --extra adk
uv run --locked --extra adk ruff check .
uv run --locked --extra adk pytest -q
uv build --wheel
```

The `adk` extra selects the pinned native runtime/provider dependencies. Import
the context helper without that extra when no native agent adapter is needed.
For independent installation, install this wheel with its declared first-party
contract, MCP-client and evaluation wheels. Authoring `tool.uv.sources` paths
are conveniences; installed wheels do not use those paths.

The library does not create approvals, select a model, provision a cloud target,
publish a report or promote unreviewed output. Current rights, reviewed sharing
and protected actions require trusted executing adapters. Fixture/native
regressions prove technical boundaries; professional output acceptance remains
with each role's evaluation and human workflow.
