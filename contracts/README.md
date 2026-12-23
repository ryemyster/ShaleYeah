# Employee contracts

This package describes an employee's job, assigned work, evidence, context and
human review. An employee can be a SHALE YEAH specialist or an externally supplied
agent. The same records work in Python and TypeScript without an agent framework,
model client, MCP client, database or coordinator.

The source of truth is
[employee-0.1.0.schema.json](shaleyeah_contracts/schemas/employee-0.1.0.schema.json),
a JSON Schema 2020-12 document. Both validators read it. TypeScript declarations
are generated from it; Python uses ordinary dictionaries validated at the boundary.
The [fixtures](fixtures/records.json) contain synthetic Geologist examples, including
zero confidence, unknown porosity, blocked work, a replacement employee and review
decisions. They are format examples, not qualified geological findings.

[ADR 0002](docs/0002-context-lifecycle.md) specifies private employee context,
reviewed sharing, selection budgets, compaction, invalidation and export/deletion.
Its [synthetic examples](fixtures/context-lifecycle.json) use the same 0.1.0
records. Tests validate example shapes and reference binding; the sixteen expected
policy scenarios are acceptance specifications for #672/#673, not an implemented
authorization/retrieval service.

[ADR 0003](docs/0003-authority-and-review.md) specifies trusted employee authority,
restricted local/authenticated remote modes and human approval bound to the
reviewed inputs, work product and operation. Its
[reference cases](fixtures/authority-review.json) exercise existing validator
comparisons and define backend acceptance scenarios for identity, review, replay,
audit, secrets and data access. These are policy requirements; the package does
not authenticate callers or implement execution grants.

[ADR 0004](docs/0004-composition-conformance.md) specifies replacement employees,
tool-only and agent-only use, third-party MCP tools and optional coordination.
It selects the pinned MCP 2025-11-25 reference profile and keeps A2A unqualified.
Its [composition cases](fixtures/composition-conformance.json) add 34 executable
record comparisons and 28 future adapter scenarios, including a generic MCP
transcript and fake external employee record chain. The transcript/scenarios are
acceptance targets; this package does not implement or certify those transports.

Connector records use a separate [data-connectors profile 0.1.0](shaleyeah_contracts/schemas/data-connectors-0.1.0.schema.json):
`data-connector-manifest`, `source-fetch-request`, `source-artifact` and
`connector-status`. Contracts package 0.2.0 adds `validateSourceContract` /
`validate_source_contract` and private `validateConnectorConfiguration` /
`validate_connector_configuration`. Existing employee 0.1.0 schema and validator
acceptance remain unchanged; employee validators reject source records. Explicit
source validators reuse the pinned employee profile's scope/evidence definitions
through an offline schema registry. The generator combines definitions mechanically
for declarations; it does not create another wire profile.

Private connector configuration has two versions, and the validator picks by
`contractVersion`. 0.1.0 names one adapter and a workspace. 0.2.0, in the
[0.2.0 schema](shaleyeah_contracts/schemas/data-connectors-0.2.0.schema.json), selects a
transport and a sign-in provider separately, and adds the `list` operation, JSON sources and the
[geological formats](../connectors/README.md#geological-formats). In TypeScript both are `AnyConnectorConfiguration`.

Source artifact validation binds content-hash/reference identity, time order,
credential-free logical URI and unique unit fields. Private configuration is
validated independently and is never an employee/source wire record. The
[connector runtime](../connectors/README.md) verifies actual bytes, rights grants,
freshness, units and audit at execution; schema validation alone cannot do that.

## Install and use

Installation metadata permits Node 22 or newer for TypeScript and Python
3.11–3.14 for Python. Local checks use Node 26 and Python 3.12; CI uses Node 22
and Python 3.12. Other version combinations need qualification before a release
claims them as verified. These packages are built locally; they have not been
published to npm or PyPI.

From this directory:

```sh
pnpm install
pnpm build
pnpm test:ts
uv sync --locked
uv run --locked pytest --cov=shaleyeah_contracts --cov-fail-under=90
pnpm lint
pnpm check:isolation
```

After copying this directory to another repository, the same commands work
without the SHALE YEAH root config or SDK. In that separate repository, pnpm
creates its own lockfile; this monorepo uses the workspace lockfile. Python has
its own committed `uv.lock`.

TypeScript:

```typescript
import { validateContract, type EmployeeContract } from "@shaleyeah/contracts";

const employeeRecord: EmployeeContract = validateContract(untrustedJson, {
  expectedScope: currentScope,
  expectedTaskRevision: currentTaskRevision,
  expectedProductRef: currentProductRef,
});
```

Python, installed from this directory or a built wheel:

```python
from shaleyeah_contracts import validate_contract

employee_record = validate_contract(untrusted_json, {
    "expectedScope": current_scope,
    "expectedTaskRevision": current_task_revision,
    "expectedProductRef": current_product_ref,
})
```

The three expectation options are optional, independent comparisons. Supply
only those relevant to the record. `expectedScope` contains customer, asset,
task and employee IDs. `expectedProductRef` contains the artifact ID, revision
and URI. They must come from the caller's current assignment/review state.
Validation returns the supplied record unchanged or raises
`ContractValidationError`, with a stable `code` and value-free `issues`.
Consumers should branch on the code; diagnostic paths/order are not a shared
cross-language wire format.

For a charter, callers can supply `trustedAuthority`: employee ID, customer ID,
allowed capabilities and an authority-policy ID/version. The validator compares
the charter with that separate policy, rejects extra capability claims and checks
the policy's shape. A caller must obtain this policy through a trusted boundary.
Supplying a model's own policy claims would defeat the comparison.

## Records and invariants

| Kind | Purpose | Required boundary |
| --- | --- | --- |
| `employee-charter` | Job, human owner, responsibilities, non-goals, inputs/outputs and policy/eval references | Stable employee ID, business role and capability IDs are separate from Roman display names; all four context-isolation dimensions are declared |
| `task-assignment` | Outcome, inputs, constraints, required capabilities and status | Customer/asset/task/employee scope; task ID matches its scope; completed work references a product |
| `work-product` | Inputs, findings, evidence, assumptions, uncertainty, blockers and review state | Artifact/task revisions; ready/final work has inputs, evidence and findings; final work references approval; blocked/failed work declares blockers |
| `context-manifest` | Selected evidence, private work and reviewed shared knowledge | Scope/task revision, policy, item/byte/token limits and retention expiry; assembly precedes expiry; listed items fit the item budget |
| `review-request` | Decision requested for a specific work product | Scope/task revision, exact artifact ID/revision/URI and reviewer-policy reference |
| `review-decision` | Human decision, reason and audit reference | Reviewer identity/policy references and exact request/product/task revisions |

Evidence records carry source URI, SHA-256 content hash, revision, as-of time,
access classification and usage-policy reference. A hash is a declared value;
validation does not retrieve content or verify that value. Findings include
units, using `not_applicable` when a unit does not apply. Measured findings need
evidence; assumed findings need a declared assumption; unknown findings have a
null value and a reason. Every internal evidence/assumption reference resolves
within the work product, and IDs within each collection are unique. Confidence
is optional and ranges from 0 through 1; zero stays zero.

Shared knowledge includes its origin scope, evidence, usage/retention policy
and review-decision reference. Cross-customer sharing is rejected by this profile.
Explicit same-customer cross-employee/task/asset references describe a proposed
handoff; trusted retrieval and promotion policy must decide whether to use them.

Dates use RFC 3339 with a time zone and at most millisecond precision to avoid
different chronological results between Python and JavaScript. Closed objects
reject undeclared fields, including framework session state and credential
fields. Non-JSON values, malformed dates/URIs, unknown kinds/enums, and absent
required fields fail rather than gaining silent defaults.

## Versions and compatibility

Employee records and LAS/CSV connector records declare `contractVersion: "0.1.0"`.
Source artifacts in any other format declare `contractVersion: "0.2.0"` and use the
[0.2.0 source profile](shaleyeah_contracts/schemas/data-connectors-0.2.0.schema.json).
The profile uses the same scope/evidence fields and content-hash semantics; it
adds no employee fields. Package versions track
public API releases; each schema profile has its own version. Package 0.3.0
supports employee 0.1.0, LAS/CSV connector 0.1.0, explicitly selected JSON source
0.2.0 and the separately selected event 0.1.0 profile. Artifact/task revisions, policy versions and eval-profile
versions are separate; changing an input or work product is not a schema upgrade.

| Change | Rule |
| --- | --- |
| Populate/omit an already declared optional field such as aliases | Compatible within 0.1.0; fixtures cover both |
| Documentation or binding repair that preserves accepted values and meaning | Patch release; regenerate and rerun parity |
| Add a new optional field | Structurally additive, but closed old validators reject it; publish a new schema version and require explicit consumer support before sending it |
| Add required fields, remove/rename fields, change units/meaning or accepted enums | Breaking; publish a new version, migrate consumers explicitly and retain old fixtures during any supported transition |

Before 1.0, contract changes use a new minor version; from 1.0 onward, breaking
changes use a new major version. Source validation selects exactly 0.1.0 for existing records or 0.2.0 for JSON
source artifacts; employee validation selects only 0.1.0. Unsupported string
versions fail with `unsupported_version`; there is no
automatic downgrade, coercion or latest-version selection. A missing/non-string
version is an invalid contract.

To change the schema: add failing shared cases first, edit the canonical JSON,
run `pnpm generate`, then run build, lint and both test suites. The generation
check rejects stale declarations. Generation mechanically wraps the definitions
to emit unused option/policy types too; it defines no second business model.
Generated types describe field shapes; conditional and reference rules still
require runtime validation.

## Trust, adoption and verification limits

This library performs structural validation and explicit caller comparisons.
It cannot authenticate a reviewer, establish policy provenance, verify a
referenced approval, authorize a tool call, check source rights, enforce actual
byte/token use, redact secrets embedded in free text, or implement durable
context/review/resume. Do not treat a valid `approved` field as permission to act.
The authenticated trust design is [ADR 0003](docs/0003-authority-and-review.md),
delivered by #573; HTTP entry enforcement is #678. Context policy/storage is #571/#672;
review binding and continuation are #673; connector behavior is implemented by [connectors/](../connectors/README.md) under #670. Evaluation
profiles/results are #666/#667. These contracts currently reference eval profiles.

The TypeScript SDK's domain schemas describe calculation inputs/results; they
are distinct from these portable employee records. All fourteen ADK/Python
employees now consume the shared contracts and installed helpers. SDK 0.4 removes
the former runtime/configuration records under the explicit
[public API migration](../sdk/MIGRATION.md). New employee boundaries consume this
package rather than copying ad hoc Python/TypeScript wire schemas.

`pnpm test` runs identical shared valid/invalid fixtures in both languages with
a 90% minimum line-coverage gate. CI checks generation drift, build, lint, both
suites and isolated installation. `pnpm check:isolation` builds an npm archive and
Python wheel, installs each into a temporary outside consumer and validates a
record there. It does not deploy an employee or certify professional performance.
The isolation script requires bash on Linux/macOS. Native Windows packaging
verification remains part of #578/#674's support and extraction work.

The implementations use [Ajv's 2020-12 validator](https://ajv.js.org/json-schema.html)
and [Python jsonschema with format checks](https://python-jsonschema.readthedocs.io/en/stable/validate/);
[json-schema-to-typescript](https://github.com/bcherny/json-schema-to-typescript)
generates the declarations. Runtime validation remains authoritative.

Apache 2.0; see [LICENSE](LICENSE).

## Correlated employee events

Package 0.3.0 adds `validateEvent`, `validateEventContext`, `redactEvent` and
`EventValidationError` from `@shaleyeah/contracts/events`; Python imports their
snake-case equivalents from `shaleyeah_contracts.events`. The separate
[event schema](shaleyeah_contracts/schemas/employee-events-0.1.0.schema.json)
and [shared fixtures](fixtures/employee-events.json) cover identical boundaries.
Redaction keeps only bounded schema-allowed metadata, drops unknown fields before
serialization, replaces configured sensitive literals and rejects sensitive scope
bindings. It does not authenticate an event or anonymize arbitrary allowed IDs.
See [configuration, failure semantics and reference trace](../docs/employee-events.md).
Emitters/exporters live in runtime adapters; this package stays framework-free.
