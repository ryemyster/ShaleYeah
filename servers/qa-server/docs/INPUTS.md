# Supply QA inputs

QA works from two JSON files of the owner and the data to check. The parsers in `src/qa-rules.ts`, `src/qa-disposition.ts` and `src/qa-data.ts` define the contract.

| File | Content | Example |
| --- | --- | --- |
| Rules | An ID and a revision, up to 256 rules, and for each table where its wells, periods and values stand | [`rules.json`](../examples/rules.json) |
| Disposition policy | Which actions are allowed, who can repair, the longest time, and whether a critical defect can be an exception | [`disposition-policy.json`](../examples/disposition-policy.json) |
| Data | One or more files in the formats below | `tests/fixtures/qa.ts` |

**The numbers and rules in the examples show the format. Your data owner has to choose them.**

## Write a rule

Every rule has an `id`, a `revision`, the `sourceId` of the file that it checks, a `severity` (`critical`, `major` or `minor`), a `repairOwner` and `applicable`. A rule with `applicable: false` is listed as left out. What else it needs depends on its `type`:

| `type` | Further fields |
| --- | --- |
| `completeness` | `field` |
| `correctness`, `contradiction` | `field`, `referenceSourceId`, `tolerance` in the unit of the value |
| `units` | `field`, `expectedUnit` |
| `identity` | `expectedAssetId`, `expectedWellId` |
| `duplication` | `keys`: one or more of `wellId`, `period`, `id` |
| `freshness` | `maxAgeSeconds` |
| `provenance` | none |

An unknown type, an extra field or the same ID twice is refused. A rule cannot hold code.

## Name the data

| Format | What it is |
| --- | --- |
| `csv` table | Your own list or a published one. The rules say where its columns are |
| `normalized-qa-data` JSON | Rows with `assetId`, `wellId`, `period`, `asOf`, and `fields` with `value`, `unit` and `basis` |
| Work product of another employee | Its findings are the fields. The rules can name the findings that state the well and the period |

For a table, add an entry to `sources` of the rules:

```json
{
  "sourceId": "evidence.wells",
  "columns": { "assetId": { "constant": "your-asset" }, "wellId": { "column": "API" }, "period": { "constant": "current" } },
  "fields": { "measuredDepth": { "column": "TD_FT", "basis": "measured" } }
}
```

- **Two files are compared by asset, well and period.** All three have to be written the same way in both. QA does not translate an API number or a date.
- **The unit** of a column comes from `units` of the source in the connector configuration. A column without one has no unit, and QA guesses none.
- **An empty cell is unknown.** Text that is no number stays text.
- A table can have up to 10,000 rows. Numbers use a point and no separators for thousands.

## Operator configuration

`loadQABinding` reads `QA_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `profileSourceRef` names the rules and `policySourceRef` the disposition policy.
- `connectorConfiguration`: the [files](#name-the-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a report and a review. `maxSourceAgeSeconds` is the oldest source that counts. `retentionSeconds` is how long a result can be read again, at most a day.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_disposition`, destination `private-qa-dispositions`, the scopes `qa:read`, `qa:review`, `qa:record` and `source:read` and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A disposition can last no longer than the review policy.

## Name the files

Every file is read through the [shared connector runtime](../../../connectors/README.md). It checks the current grant, the hash, the age and the format, and records each read or refusal in the audit file. Nothing replaces a file that it refuses: the rules on it are UNTESTED or ERROR, and the others still run. Without the rules or the policy, nothing runs.

`connectorConfiguration` in the private binding is the [standard connector configuration](../../../connectors/README.md#configuration-versions) 0.2.0, with all files in one private folder:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "wells.csv",
    "format": "csv",
    "units": [{ "field": "TD_FT", "unit": "ft", "origin": "operator-declared" }],
    "evidence": { "id": "evidence.wells", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The grant in the same configuration says who may read which source, and until when. The grant, the two source references and the review policy may change while the server runs, and count at once. Any other change stops it until it is started again.

A task has up to 64 files. Next to your own data, a table that an [agency publishes](PUBLIC_DATA.md) can be the reference of a rule.

Excel, PDF and databases are not read: export a table first. No rule library of a vendor or a standards body is included.
