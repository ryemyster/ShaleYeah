# Supply Research inputs

Research works from three operator exports as UTF-8 JSON, each with `version: "0.1.0"`. The parser in `src/research-packet.ts` defines the contract; `tests/fixtures/source-oracles.json` shows every field with made-up data.

| Export | Content |
| --- | --- |
| Plan | Exact plan ID and revision, `queryType` (`market` or `competition`), topic, region, timeframe and date, the subjects, the questions with their required documents, optional documents, and declared disagreements |
| Corpus | The documents: ID and revision, publisher, class and address of the source, dates of publication, data and retrieval, and named sections of text |
| Policy | The greatest age of a publication in days, unknown dates as visible gaps, exact repeats, and private recording only |

Dates have a time and an offset. A missing date of publication or of the data is null, and stays unknown. IDs use letters, digits and `_.:/-`, so that every document can be named in a call. Names such as a publisher or a subject are free text.

A finding is about a subject if its quote names exactly one subject of the plan. The hashes of the files are separate from the hashes of the sections that quotes use.

## Operator configuration

`loadResearchBinding` reads `RESEARCH_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `planSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_research_packet`, destination `private-research-packets`, Research read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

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

A task can also have up to 13 `json` files of documents in the same format, such as the ones that the [import](PUBLIC_DATA.md) writes. Their documents join the supplied ones, and no ID may appear twice. To let a question use one, name it in `requiredDocumentIds` or `optionalDocumentIds` of the plan.

The server opens no web page, and no tool takes an address. Web pages, PDF and paid services are not read: export the text into the agreed format first. The time of retrieval is not the date of a publication.
