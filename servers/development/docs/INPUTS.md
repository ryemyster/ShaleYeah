# Supply Development inputs

Development works from three operator exports as UTF-8 JSON, each with `version: "0.1.0"`. The parser in `src/development-packet.ts` defines the contract; `tests/fixtures/source-oracles.json` shows every field with made-up data.

| Export | Required content |
| --- | --- |
| Plan | Project/plan/inventory/forecast/cost revisions; as-of date and elapsed-day anchor; budget/currency and horizon; activities, durations, predecessors, demands, phases and completion milestones; option membership, supplied priority/resource-set/constraint references; questions and required evidence |
| Corpus | Original attributed document sections; reviewed inventory and forecast well scope; resource availability windows and prior bookings; quoted rates with units and basis; reported readiness windows; dated activity actuals and safety/quality metrics |
| Policy | Exact project/plan scope; required activity/well/phase/rate/constraint coverage per option; required actuals and metrics; currency, line rounding, generation method and declared conflicts |

Dates use `YYYY-MM-DD`. Planning units are `elapsed-day`; resource counts are integers and decimal inputs are bounded strings. Windows are half-open, so a booking ending on day 5 does not occupy day 5. A constraint marked operator-reported-ready is a planning assertion, not a permit or execution authorization. Known blocked constraints can establish an infeasible option. Unknown required readiness blocks qualification.

Original sections carry project/plan identity and evidence revisions. Normalized source claims remain operator-attested; citation identity does not validate their engineering meaning. Activity cost reports and safety/quality metrics are attributed reports, not independently verified facts. Optional missing reports remain unreported.

The bounded backend accepts up to 64 activities, 16 options and 256 option/activity slots, with at most 512 calendar boundaries and 250000 charged planning work units. The source layer also limits bytes, record sizes and freshness. Oversized planning returns `planning_limit`; split or simplify the supplied scope before retrying. It never silently returns a partial feasible plan.

## Operator configuration

`loadDevelopmentBinding` reads `DEVELOPMENT_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `planSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_development_packet`, destination `private-development-packets`, Development read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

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

No vendor-native or paid-source mapping is verified. Schedules, spreadsheets, maps and paid planning systems are not read: export them into the agreed format first. The time of retrieval is not the date of a document.
