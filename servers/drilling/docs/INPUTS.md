# Drilling inputs and private binding

Measured depth (MD) follows the wellbore; true vertical depth (TVD) measures the vertical distance from a declared reference. A datum identifies that reference.

Three operator exports use `version: "0.1.0"`. Preserve and hash their exact bytes separately. The parser in `src/drilling-packet.ts` defines the contract; `tests/fixtures/source-oracles.json` illustrates every field with synthetic data.

| Export | Required content |
| --- | --- |
| Design | Exact `designRef`, `wellRef`, `formationRef`, as-of date, target MD/TVD with units/datums, source basis, supplied options with casing/mud/completion references and ordered hole sections, required evidence revisions and questions |
| Corpus | Original evidence sections tied to the same well/design/formation and dates, normalized quoted cost lines, sequential schedule phases, offset applicability and hazard/mitigation review rows |
| Policy | Well/design identity, currency and explicit half-up-cents policy, required costs/phases by option, required offsets/hazards and declared conflicts |

Decimals are bounded non-negative strings with at most six fractional places. Targets are positive. MD/TVD are distinct; a missing TVD cannot be inferred from MD. Every depth declares `ft` (international foot exactly 0.3048 m) or `m` and the same explicit datum. Null units/datums and US survey feet remain exceptions. Sections must cover zero through supplied target MD in declared order; bottom TVD cannot exceed MD or decrease. These are consistency checks, not trajectory or casing design validation. Component references remain supplied claims.

Costs name quantity, unit, rate, per-unit, currency and an original quote section. Units/currency must agree; no FX or default rates are inferred. Exact line amounts and exact scope total remain rational strings, with cents rounded half up from the exact amount. Explicit zero is permitted; missing required lines leave the total unknown. This scope excludes any unquoted costs or contingencies. Schedule rows explicitly declare sequential order and decimal days; no concurrency, critical-path or drilling-speed calculation is inferred.

Hazards and offsets name exact source sections. Required hazard rows apply to every supplied option; unknown status/severity, unreviewed mitigation, absent identified-hazard mitigation references, missing offsets and unknown applicability block readiness. Reported severity is operator data, never a calibrated probability. Document identity, original text and byte citations do not verify semantic engineering conclusions. A qualified engineer assesses those conclusions.

## Operator configuration

`loadDrillingBinding` reads `DRILLING_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `designSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_drilling_packet`, destination `private-drilling-packets`, Drilling read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

## Name the three files

Every file is read through the [shared connector runtime](../../../connectors/README.md). It checks the current grant, the hash, the age and the format, and records each read or refusal in the audit file. Nothing replaces a file that it refuses.

`connectorConfiguration` in the private binding is the [standard connector configuration](../../../connectors/README.md#configuration-versions) 0.2.0, with the three `json` sources in one private folder:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "corpus.json",
    "format": "json",
    "units": [],
    "evidence": { "id": "evidence.corpus", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The grant in the same configuration says who may read which source, and until when. The grant, the three source references and the review policy may change while the server runs, and count at once. Any other change stops it until it is started again.

A task can also have up to 13 `csv` tables of [public records](PUBLIC_DATA.md). They are shown to the employee and the reviewer. No value and no exception is taken from them.

No vendor-native or paid-source mapping is verified. Native WITSML and paid planning systems are not read: export them into the agreed format first. The time of retrieval is not the date of a document.
