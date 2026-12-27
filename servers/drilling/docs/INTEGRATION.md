# Drilling tool and human review integration

Configured MCP tools use host-derived identity. Callers cannot supply a principal, credential or output path in arguments. Source metadata and reads require current source/customer/asset/task/employee rights; drafting also requires export permission.

| Tools | Arguments / result |
| --- | --- |
| `read_drilling_inputs` | Exact `taskRef`; design, options, questions, documents, policy and public records |
| `read_drilling_source` | Exact `sourceRef`, code-point `offset`/`maxChars`; a page of the source |
| `read_drilling_evidence` | `taskRef`, `evidenceRef`, `sectionId`, pagination; the original words, with the identity of the document |
| `cite_drilling_evidence` | The same selection, a literal `quote`, optional occurrence; UTF-8 span and hash, computed by the backend |
| `get_context_source_metadata` | `sourceRef`, `operation` read/export; current permitted metadata without text |
| `design_drilling_program`, `estimate_well_costs`, `assess_drilling_risks` | Exact `taskRef`; program and depths, quoted costs and days, or hazards and offsets, with exceptions |
| `draft_drilling_packet` | `taskRef`, work `revision`, `summary` and `observations`; canonical `work`/`drilling` |
| `prepare_review` | Exact candidate `work,drilling,context,evaluations`, expected previous digest or null |
| `get_review_status` | Optional scoped `reviewId`; durable current checkpoint |
| `record_drilling_packet` | Exact `reviewId`, `packetDigest`, `grantId`; receipt of the private record |

Each observation has a `questionId`, a `kind` (observation/exception/question), a statement and citations: a document, a section and the quoted words. Drilling finds the words, computes their UTF-8 span and SHA-256, and gives each observation its identity. If words are missing or appear more than once, the refusal says which observation and citation is meant. A refused tool returns `success: false` with a `blocker`. All questions and required documents need a quoted answer. An exact quote does not show that a conclusion is right.

## Separate human workflow

From the backend package, with `DRILLING_CONFIG_FILE` selecting current operator/reviewer enrollment:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
```

Inspection creates a new 0600 file, refuses overwrite/symlinks and prints only receipt metadata. Inspect the source bytes, assumptions, proposed observations, common work, context and installed evaluation evidence there. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. Choose `reject` or `approve` in the same command when appropriate.

A change request does not edit sources. Revise the actual operator exports/assumptions, issue current artifact/task revisions, redraft and prepare with the expected head. Approval is tied to the exact digest and current qualification/source/reviewer authority. A changed revision or revoked grant requires fresh review. The model tool list has no human approve/decide command.

Install qualification evidence with the role's `tests/eval/run_fixture_evals.py --packet ... --observed ... --evidence-directory ... --output ... --code-revision ...`, using the inspected packet and actual output. Configure the private verifier with Python executable, evidence directory, policy file, tested revision and `caseId: "control_base"`. See the employee [evaluation guide](../../../agents/drilling-engineer/docs/EVALUATIONS.md). The installed verifier rebuilds reports and binds exact output; a claimed passing label is insufficient.

`record_drilling_packet` records the approved private packet once. Restart/retry returns the same receipt; it is a private record only. It approves no design, AFE, spud or field work, and certifies no safety.
