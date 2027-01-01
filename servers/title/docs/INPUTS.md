# Title inputs and private binding

Title works from three operator exports, each with `version: "0.1.0"`. Preserve the exact bytes and hash each export separately. The exported schemas and parser in `src/title-packet.ts` define the accepted shapes; the synthetic `tests/fixtures/source-oracles.json` illustrates every field without representing a real tract.

| Export | Required content |
| --- | --- |
| Examination | `examinationRef`, exact `tractRef` and jurisdiction, examination `asOfDate`, party registry, half-open depth bands, required instrument revisions and questions |
| Corpus | `corpusRef`, instruments with recording identity, tract/jurisdiction, effective/recorded dates, explicit sequence/predecessors, original sections and normalized opening, transfer, burden and lease facts |
| Policy | `policyRef`, NRI requests with exact required burden revisions and supplied-schedule coverage, required lease revisions and declared conflicts |

Every normalized fact names its original section. Interest kinds are `record-title` and `operating-rights`. Shares are bounded non-negative rational strings (`1/2`, `0/1`), never floats. Transfers declare `fraction-of-grantor` or `fraction-of-whole`; burdens declare `working-interest` or `whole`. A null basis is unknown. Required missing burdens cannot become zero. Depth uses explicit `ft` or `m`; no implicit conversion or partial-band allocation is performed.

The current method requires complete supplied opening balances for each interest kind and examination band. An omitted share leaves an unknown holder and blocks completion. The method uses declared sequence/predecessors, not inferred legal priority. Duplicate identities/recordings, future or wrong-tract instruments, unknown parties, over-conveyance, conflicting claims, incomplete coverage and unknown post-term holding status cannot establish a ready packet. Primary-term dates are supplied facts, not legal expiry decisions.

## What the tools show

The tools for reading return names and words. The draft holds every value as it was calculated, and only the draft is reviewed.

| Value | How it is shown |
| --- | --- |
| Shares | For each depth the holders by name, separately for record title and operating rights. Exact fractions. "Only" stands before the holder of the whole |
| Net revenue | Whose it is, at which depth, and what is left of the whole. The draft holds each part of the calculation |
| Burdens | Whether a royalty is a part of the working interest or of the whole |
| Chain | Whether it is complete: that this is unknown, or no with the required instruments that are missing. The instruments in their order, and who conveyed what to whom |
| Lease | That it is unknown whether the lease still runs, when the primary term ends, whether it had ended on the day of the examination, and what nobody examined |
| Exceptions | What is wrong in words, with the code, the instrument, the holder and the depth |
| Sections | The words of a section up to 600 characters. A longer one is read with `read_title_instrument` |
| Published tables | The rows, up to 20, each beside what the same name holds here. It is unknown which one is right, and the table proves no share |

A name that does not exist is refused with `wrong_instrument_name` or `wrong_question_name` and the ones that do. A refusal
never holds the text of a source. The revision of an instrument may be left out if only one was supplied.

## Operator configuration

`loadTitleBinding` reads `TITLE_CONFIG_FILE` as an owner-only file (0600). It rejects symlinks, changed bytes, wrong UID/enrollment, expired/revoked grants and configured credential content. State directories must be private. Keep sources, credentials, state and audit files outside a shared checkout.

The binding contains:

- `version: "0.2.0"`, `qualification` and `sourceAuthority: "operator-attested-export"`.
- A private `directory`, required `auditFile`, and run/trace `correlation`.
- A shared `task` assignment with customer/asset/task/employee scope and exact input artifacts; `examinationSourceRef`, `corpusSourceRef` and `policySourceRef` select those revisions.
- `connectorConfiguration`: the [three files](#name-the-three-files), and who may read them until when.
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a packet and a review. `maxSourceAgeSeconds` is the oldest source that counts.
- `localOperator` UID/subject enrollment and private `sensitiveFiles` for secret scanning.
- Optional `review` containing the exact shared review policy, separate `localReviewer` enrollment and an installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default.

The review policy uses operation `record_title_packet`, destination `private-title-packets`, Title read/review/record scopes and all three mandatory gates: no blockers, evidence present, evaluation present. Approval without an installed current verifier fails. A file that no longer has its declared hash is refused at its next read.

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

A task can also have up to 13 `csv` tables of [public ownership records](PUBLIC_DATA.md). They are shown to the employee and the reviewer. No share, chain or exception is taken from them.

No vendor-native or paid-source mapping is verified. Retrieval time is distinct from the examination and instrument dates.
