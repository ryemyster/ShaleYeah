# Supply Infrastructure inputs

Infrastructure works from three operator exports as UTF-8 JSON, each with `version: "0.1.0"`. The parser in `src/infrastructure-packet.ts` defines the contract; `tests/fixtures/source-oracles.json` shows every field with made-up data.

| Export | Content |
| --- | --- |
| Plan | Exact project/plan revisions, as-of date, declared CRS and extent, peak demand by stream/unit, required evidence, alternative capacity/layer/quote/requirement references and questions |
| Corpus | Attributed original sections and dates; explicitly available versus rated capacities; declared layer CRS, extent, vintage and coverage; quote quantity/rate/unit/currency/validity; source-reported requirement states and conflicts |
| Policy | Exact project/plan scope, required demands/layer kinds/quotes/requirements, source age, currency, budget, half-up per-line cent rounding and private destination |

Dates use `YYYY-MM-DD`; nonnegative decimal inputs are bounded strings with up to six decimal places. Missing values remain null. Oil and water remain distinct even when both use bbl/d. Rated capacity does not supply available service. The backend performs no unit or CRS conversion and no hydraulic, equipment-sizing or surveyed routing calculation.

A declared rectangle containing the requested extent establishes supplied planning coverage only. Missing gathering, water, rights or permit layers remain exceptions. Original source dates are separate from retrieval time. Quote totals cover supplied scope only; unlisted work is not a complete project estimate. A known permit block remains an attributed block in advisory work; unknown required evidence prevents qualification.

## Operator configuration

`loadInfrastructureBinding` reads `INFRASTRUCTURE_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `planSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_infrastructure_packet`, destination `private-infrastructure-packets`, Infrastructure read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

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
