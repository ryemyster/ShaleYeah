# Supply Decision inputs

Decision works from three operator exports as UTF-8 JSON, each with `version: "0.1.0"`. The parser in `src/investment-packet.ts` defines the contract; `tests/fixtures/source-oracles.json` shows every field with made-up data.

| Export | Content |
| --- | --- |
| Plan | Exact project and plan revisions, the as-of date, required documents, the specialists whose reviewed work is needed, required cost IDs, and the questions |
| Corpus | Attributed original sections with their dates; for each specialist the original work, review request and decision, its limits and dissent; metrics with unit, period and valuation basis; price and costs; the comparable portfolio; conflicts |
| Policy | The mandate with its limits, and for each specialist who may have reviewed it, under which policy, until when, with the hashes of exactly what was reviewed |

Dates use `YYYY-MM-DD`. Amounts are text with two decimal places, such as `9000000.00`, and metrics are decimal text that can be negative. Zero is a value, and a missing value stays null. No exchange rate, discount rate, cost, risk score or payback is filled in.

A specialist's work can be unreviewed in its own record while a separate human decision approves it. Decision keeps that difference. It does not check whether the reviewer of another role was right. A change of a source, the mandate or an enrollment makes an earlier packet invalid.

## Operator configuration

`loadDecisionBinding` reads `DECISION_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `planSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_investment_packet`, destination `private-investment-packets`, Decision read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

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

No vendor-native or paid-source mapping is verified. Spreadsheets, data rooms and portfolio systems are not read: export them into the agreed format first. The time of retrieval is not the date of a document.
