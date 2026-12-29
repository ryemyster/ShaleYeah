# Supply Reporter inputs

A task has one JSON file with the owner's requirements, and one file for each reviewed work. The parsers in `src/report.ts` and in `sdk/src/shared-work.ts` define the contract.

## Write the requirements

Start from [`requirements.json`](../examples/requirements.json). **The values show the format. The report owner has to choose them.**

| Field | Meaning |
| --- | --- |
| `audience`, `purpose` | For whom the report is, and what for |
| `templateId` | The name of your own template. The Reporter writes it into the report and applies no layout |
| `disclosures` | What every reader has to see. Each one stands in the report word for word |
| `maxEvidenceAgeDays` | How old the evidence behind a source may be, 1 to 3,650 days |

## Get reviewed work

The reviewer of the other employee shares it, from the package of that employee's server and with its own configuration:

```sh
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json \
  node examples/review.mjs share REVIEW_ID reporter /absolute/private/exports/geology.json
```

- **Only saved work can be shared:** approved, and then stored by that employee. The reviewer still needs the current rights.
- **The file names one recipient.** `reporter` is the `employeeId` in the scope of the Reporter's task. No other employee's server accepts it.
- It holds the work, its task, the request and the decision. The sources behind it and the employee's own details stay where they are.
- **Its hash finds a change, but it is no signature.** Whoever can write the file can change both. So keep the folder private, and take files only from the reviewer.

All servers of this repository have this command. A program of your own can write the same format.

The customer and the asset have to be those of the Reporter's task. A new revision is a new file, with a new hash in the configuration. A task can have up to 31 of them.

## Operator configuration

`loadReporterBinding` reads `REPORTER_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `requirementsSourceRef` names the requirements. Every other input is reviewed work.
- `connectorConfiguration`: the [files](#name-the-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a report and a review. `maxSourceAgeSeconds` is the oldest file that counts. The age of the evidence behind it is `maxEvidenceAgeDays` of the requirements.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `release_report`, destination `private-reviewed-reports`, the scopes `reporter:read`, `reporter:review`, `reporter:release` and `source:read` and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails.

## Name the files

Every file is read through the [shared connector runtime](../../../connectors/README.md). It checks the current grant, the hash, the age and the format, and records each read or refusal in the audit file. Nothing replaces a file that it refuses.

`connectorConfiguration` in the private binding is the [standard connector configuration](../../../connectors/README.md#configuration-versions) 0.2.0, with all files in one private folder:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "geology.json",
    "format": "json",
    "units": [],
    "evidence": { "id": "evidence.geology", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The grant in the same configuration says who may read which source, and until when. The grant, the reference to the requirements and the review policy may change while the server runs, and count at once. Any other change stops it until it is started again.

**The Reporter needs no outside data source.** Everything in a report comes from reviewed work, so public data reaches it through the employee who examined it. Word, PDF and slide templates are not read or written: the report is Markdown.
