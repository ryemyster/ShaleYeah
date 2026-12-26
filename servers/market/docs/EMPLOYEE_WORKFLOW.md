# Assigned market scenarios and human review

The operator supplies an owned 0600 `MARKET_CONFIG_FILE` and private source files.
The file binds one task and principal to a market mandate, dated price series and
commercial assumptions. These are local operator-attested exports. Every one is read
through the [shared connector runtime](../../../connectors/README.md), which checks the
current grant, the hash, the age and the format, and records each read or refusal in the
audit file. Nothing replaces a file that it refuses.

## Binding and source contracts

The binding's closed schema lives in `src/configuration.ts` and uses:

| Field | Purpose |
| --- | --- |
| `version`, `sourceAuthority`, `qualification` | `0.2.0`, `operator-attested-export`, and explicit fixture/live status |
| `task` | Common TaskAssignment with customer/asset/task/employee scope, revision and exact input artifacts |
| `mandateSourceRef`, `seriesSourceRef`, `assumptionsSourceRef` | Exact bound input IDs/revisions |
| `connectorConfiguration` | The [three files](#name-the-three-files), and who may read them until when |
| `sourceOperations`, `localOperator` | `read` lets the employee look at a source, `export` lets it use the source in a packet and a review; and the enrolled local UID |
| `directory`, `auditFile`, `correlation` | Owned 0700 storage, required redacted JSONL audit and run/trace identifiers |
| `sensitiveFiles`, `maxSourceAgeSeconds` | Secret-file references for content scanning and the source metadata age limit |
| `review` | Optional exact review policy, separate local reviewer enrollment and installed `qualificationConfigFile` |

### Name the three files

`connectorConfiguration` is the [standard connector configuration](../../../connectors/README.md#configuration-versions)
0.2.0, with the three `json` files in one private folder:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "series.json",
    "format": "json",
    "units": [],
    "evidence": { "id": "evidence.series", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The grant in the same configuration says who may read which source, and until when. The grant, the
three source references and the review policy may change while the server runs, and count at once. Any
other change stops it until it is started again.

**From version 0.1.0:** each entry of `sources` moves into `connectorConfiguration.sources`, with its file name
as `locator` and the evidence, format, units and notes of its artifact. `sourceGrant` becomes
`connectorConfiguration.grant`. A file of version 0.1.0 is refused. Remove `modelConfigFile`: the server
calls no model any more.

**Add published prices** as further sources, up to 13 files. [Import published prices](PUBLIC_DATA.md) makes them.

### What the files hold

The mandate declares commodity, region, analysis as-of, daily/monthly frequency,
required periods, benchmark/realized series IDs, target unit, required scenarios
and observation/conversion age limits. Each series preserves source URI, native
unit/location, spot-benchmark/realized basis, observation periods, retrieval time,
publication vintage and optional applicable heat content. Future assumptions
supply explicit benchmark price, basis differential, period, unit, region and
rationale. The closed JSON shapes are in `src/market-scenario.ts`.

The SDK's `TaskSourceService` checks the task, the exact revision and the age of each source for
every use and again before an answer. The server does not fetch source URIs or execute source text. Missing periods are not
filled. A hub benchmark is not the operator's regional realized price. USD/Mcf
converts only with an applicable supplied MMBtu/Mcf factor, or with a published heat
content that the mandate names. Future assumptions
remain operator scenarios, without commercial authority.

## Prepare, inspect and decide

The employee writes a title, a summary and limitations. The backend takes the series and
the scenarios from the mandate and calculates the canonical draft. Preparation verifies
it again against current sources and binds the host's exact context manifest,
evaluations and private `record_market_scenarios` action.

The operator uses the separate CLI, from this package or its installed archive:

```sh
MARKET_CONFIG_FILE=/absolute/private/market.json node examples/review.mjs inspect REVIEW_ID /absolute/private/NEW-packet.json
MARKET_CONFIG_FILE=/absolute/private/market.json node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
MARKET_CONFIG_FILE=/absolute/private/market.json node examples/review.mjs outcomes /absolute/private/NEW-outcomes.json
```

`reason.txt` holds your reason as plain text. `reject` and `approve` use the
same command shape. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is
optional; the scorecards use it. `outcomes` lists the decisions for them. Inspection creates a new private file without printing source
text. Review enrollment is separate from the employee subject and attests the
operator's commercial review role. A human can change assumptions by supplying new
source bytes/revisions, creating a revised draft and reviewing that revision.

Approval requires installed qualification, not a model-provided evaluation label.
Its private settings declare `schemaVersion: "0.1.0"`, absolute
`pythonExecutable`, `evidenceDirectory`, `policyFile`, exact deployed `codeRevision`
and passed `caseId`. The fixed SDK guard invokes the installed verifier with bounded
input/output; the employee cannot select another program or turn the gate off.
The trusted host generates current evidence from inspected source bytes and actual
employee output using the qualified Market evidence runner. Keep these files
outside employee write access and within original retention.

After approval, the employee supervisor reads current status and resumes the exact
bound operation once. Restart and replay return the same stored result. Changed
source/task/context, revoked rights, expired grant or changed qualification blocks
continuation. Native tool confirmation cannot supply a human grant. The private
record grants no trading, contract, bid, capital or professional certification
authority. Final named human MVP acceptance remains separate from technical
qualification and operator enrollment.
