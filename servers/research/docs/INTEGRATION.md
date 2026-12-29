# Research tool and human review integration

Configured MCP tools use host-derived identity. Callers cannot supply a principal, credential or output path in arguments. Source metadata and reads require current source/customer/asset/task/employee rights; drafting also requires export permission.

| Tools | Arguments / result |
| --- | --- |
| `read_research_inputs` | Exact `taskRef`; plan, questions, policy, and every document with publisher, dates and sections. `firstWords` is how a section begins |
| `read_research_source` | Exact `sourceRef`, code-point `offset`/`maxChars`; a page of the source |
| `read_research_evidence` | `taskRef`, `documentRef`, `sectionId`, pagination; the original words, with the identity of the document |
| `cite_research_evidence` | The same selection, a literal `quote`, optional occurrence; UTF-8 span and hash, computed by the backend |
| `get_context_source_metadata` | `sourceRef`, `operation` read/export; current permitted metadata without text |
| `check_research_coverage` | Exact `taskRef`; whether a required document is missing (`status`, `statusMeaning`), for each question its required documents with their age, the other documents, each gap with its `meaning`, repeated sections and declared disagreements. It holds no words of a document |
| `draft_research_packet` | `taskRef`, work `revision`, `summary`, `findings` and `interpretation`; canonical `work`/`research` |
| `prepare_review` | Exact candidate `work,research,context,evaluations`, expected previous digest or null |
| `get_review_status` | Optional scoped `reviewId`; durable current checkpoint |
| `record_research_packet` | Exact `reviewId`, `packetDigest`, `grantId`; receipt of the private record |

Each finding has a `questionId`, a document, a section and the quoted words. The quote is the whole finding: Research writes it as the statement, and adds the subject if the quote names exactly one. `summary` and `interpretation` are the only free texts, and both are marked `unverified`. An interpretation names the documents that it rests on, and a finding has to quote each of them. Research finds the words, computes their UTF-8 span and the SHA-256 of the section, and gives each finding its identity. If words are missing or appear more than once, the refusal says which finding is meant. A refused tool returns `success: false` with a `blocker`. Every document that a question requires needs a quote. An exact quote does not show that a conclusion is right.

## Separate human workflow

From the backend package, with `RESEARCH_CONFIG_FILE` selecting current operator/reviewer enrollment:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
```

Inspection creates a new 0600 file, refuses overwrite/symlinks and prints only receipt metadata. Inspect the source bytes, assumptions, proposed findings, common work, context and installed evaluation evidence there. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. Choose `reject` or `approve` in the same command when appropriate.

A change request does not edit sources. Revise the actual operator exports/assumptions, issue current artifact/task revisions, redraft and prepare with the expected head. Approval is tied to the exact digest and current qualification/source/reviewer authority. A changed revision or revoked grant requires fresh review. The model tool list has no human approve/decide command.

Install qualification evidence with the role's `tests/eval/run_fixture_evals.py --packet ... --observed ... --evidence-directory ... --output ... --code-revision ...`, using the inspected packet and actual output. Configure the private verifier with Python executable, evidence directory, policy file, tested revision and `caseId: "control_market"`. See the employee [evaluation guide](../../../agents/research-analyst/docs/EVALUATIONS.md). The installed verifier rebuilds reports and binds exact output; a claimed passing label is insufficient.

`record_research_packet` records the approved private packet once. Restart/retry returns the same receipt; it is a private record only. It publishes nothing and approves nobody's conclusion.
