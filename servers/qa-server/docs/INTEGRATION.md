# QA tool and human review integration

Configured MCP tools use host-derived identity. Callers cannot supply a principal, credential or output path in arguments. Source metadata and reads require current source/customer/asset/task/employee rights; drafting also requires export permission.

| Tools | Arguments / result |
| --- | --- |
| `read_quality_inputs` | Exact `taskRef`; the rules, the files, the files that cannot be read and why, and the disposition policy. Nothing is checked yet |
| `read_quality_source` | Exact `sourceRef`, code-point `offset`/`maxChars`; a page of the source |
| `get_context_source_metadata` | `sourceRef`, `operation` read/export; current permitted metadata without text |
| `run_quality_tests` | Exact `taskRef`; runs the rules and keeps the result under a `resultRef` |
| `generate_quality_report` | `taskRef`, optional `resultRef`; the kept result again. Without a reference it is the newest one, and if there is none, the rules run now |
| `draft_disposition` | `taskRef`, work `revision`, `action`, `reason`, `repairOwner`, optional `resultRef` and `expiresAt`; canonical `work`/`disposition` |
| `prepare_review` | Exact candidate `work,disposition,context,evaluations`, expected previous digest or null |
| `get_review_status` | Optional scoped `reviewId`; durable current checkpoint |
| `record_disposition` | Exact `reviewId`, `packetDigest`, `grantId`; receipt of the private record |

A result has a status for each rule, `counts`, `passRate` (of the rules that ran), `coverage` (of the rules that could be checked in full), the defects, the rows that could not be checked, and `unreadSources`. `dataIsRight` is always `unknown`: that the rules held is no proof.

Each place names its `location` in the file and the `wellId`. A comparison gives `observed`, `reference`, `unit`, `difference`, `tolerance` and `overTolerance`. `reference` is what the other source says, and not the right value because of that. `untestedRows` are no defect, and they did not pass. If a value is empty, `noValueIn` names the source.

`draft_disposition` accepts `request_repair`, `defer` or `accept_exception`. QA adds the result as it was observed, the owner's policy, and `unsupportedNumbers`: numbers of the reason that stand in no result, so that the reviewer knows that nobody measured them. It refuses what the policy does not allow, and the message says what it does allow: `disposition_denied` or `exception_denied`. There is no exception for a rule that did not run. While a file of the task cannot be read, a draft is `blocked` and cannot be submitted, because the reviewer has to see every file. A refused tool returns `success: false` with a `blocker`.

| Code | Meaning |
| --- | --- |
| `no_result` | A disposition needs a result, and the rules have not run for this task yet |
| `unknown_result` | Nobody kept a result with this ID for this task |
| `revision_mismatch` | The rules or a file changed since the result |
| `expired` | The time to read the result is over |
| `invalid_inputs` | The rules or the policy are written wrong. The message says which file |

## Separate human workflow

From the backend package, with `QA_CONFIG_FILE` selecting current operator/reviewer enrollment:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
```

Inspection creates a new 0600 file, refuses overwrite/symlinks and prints only receipt metadata. Inspect the rules, the data, every defect, the proposed action, its reason and its end, and the installed evaluation evidence there. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. Choose `reject` or `approve` in the same command when appropriate.

A change request does not edit sources. Correct the actual data or rules, issue current artifact/task revisions, run the rules again, redraft and prepare with the expected head. Approval is tied to the exact digest and current qualification/source/reviewer authority. A changed revision or revoked grant requires fresh review. The model tool list has no human approve/decide command.

Install qualification evidence with the role's `tests/eval/run_fixture_evals.py --packet ... --observed ... --evidence-directory ... --output ... --code-revision ...`, using the inspected packet and actual output. Configure the private verifier with Python executable, evidence directory, policy file, tested revision and `caseId: "control_observed_pass"`. See the employee [evaluation guide](../../../agents/quality-assurance/docs/EVALUATIONS.md). The installed verifier rebuilds reports and binds exact output; a claimed passing label is insufficient.

`record_disposition` records the approved private disposition once. Restart/retry returns the same receipt; it is a private record only. The failed rule stays failed.
