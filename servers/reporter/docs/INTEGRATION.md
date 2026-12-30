# Reporter tool and human review integration

Configured MCP tools use host-derived identity. Callers cannot supply a principal, credential or output path in arguments. Source metadata and reads require current source/customer/asset/task/employee rights; drafting also requires export permission.

| Tools | Arguments / result |
| --- | --- |
| `read_report_inputs` | Exact `taskRef`; the owner's requirements, and for each reviewed work its `sourceId`, who prepared and approved it, how many findings are unknown, and `stated`: up to 40 findings with value, unit and basis |
| `read_report_source` | Exact `sourceRef`, code-point `offset`/`maxChars`; a page of the file |
| `get_context_source_metadata` | `sourceRef`, `operation` read/export; current permitted metadata without text |
| `read_reviewed_work` | `taskRef`, `sourceId`; findings, assumptions, uncertainty and confidence as they were approved, the reviewer's reason, and what the other works state |
| `check_report_sources` | Exact `taskRef`; `openPoints` with `conflicts`, `unknown` and `oldEvidence` |
| `draft_report` | `taskRef`, work `revision`, `summary`, `highlights` (each a `sourceId` and a `findingId`); canonical `work`/`publication` |
| `prepare_review` | Exact candidate `work,publication,context,evaluations`, expected previous digest or null |
| `get_review_status` | Optional scoped `reviewId`; durable current checkpoint |
| `release_report` | Exact `reviewId`, `packetDigest`, `grantId`; receipt of the private record |

`publication.markdown` is the report. `publication` also holds the caller's words, the requirements, the sources and the open points as data. `publicationAllowed` is always `false`, and `agreement` is always `nobody-compared-them`. A refused tool returns `success: false` with a `blocker`:

| Code | Meaning |
| --- | --- |
| `unsupported_number` | The summary has a number that no source has. The message names it, and the nearest value within one percent. A rounded number is refused too |
| `unknown_highlight` | The source does not have this finding. The message names all wrong highlights and every finding of every work, and the one that was probably meant |
| `source_not_supplied` | No reviewed work has this source ID. The message names the ones that there are, and for a highlight their findings too |
| `not_shared` | The work was shared with another employee |
| `source_scope` | The work is about another customer or asset |
| `invalid_shared_work`, `approval_required` | The file is no shared work, was changed, or its decision approves something else |
| `missing_sources`, `duplicate_source` | There is no reviewed work, or the same one twice |
| `invalid_requirements` | The owner's file does not have the [format](INPUTS.md#write-the-requirements) |

A draft with a conflict or with old evidence is `blocked`: it can be read, but not submitted. The specialists behind the sources have to settle it with new reviewed work.

## Separate human workflow

From the backend package, with `REPORTER_CONFIG_FILE` selecting current operator/reviewer enrollment:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
```

Inspection creates a new 0600 file, refuses overwrite/symlinks and prints only receipt metadata. Inspect the summary, the highlights, the open points and every value against its source, and the installed evaluation evidence there. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. Choose `reject` or `approve` in the same command when appropriate.

A change request does not edit sources. If a value is wrong, the employee who prepared it needs a new revision and a new review there. Approval is tied to the exact digest and current qualification/source/reviewer authority. A changed revision or revoked grant requires fresh review. The model tool list has no human approve/decide command.

Install qualification evidence with the role's `tests/eval/run_fixture_evals.py --packet ... --observed ... --evidence-directory ... --output ... --code-revision ...`, using the inspected packet and actual output. Configure the private verifier with Python executable, evidence directory, policy file, tested revision and `caseId: "control_source_faithful"`. See the employee [evaluation guide](../../../agents/reporter-agent/docs/EVALUATIONS.md). The installed verifier rebuilds reports and binds exact output; a claimed passing label is insufficient.

`release_report` stores the approved private report once. Restart/retry returns the same receipt. Whether, how and to whom it is given is a decision outside this server.
