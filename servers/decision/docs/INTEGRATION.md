# Decision tool and human review integration

Configured MCP tools use host-derived identity. Callers cannot supply a principal, credential or output path in arguments. Source metadata and reads require current source/customer/asset/task/employee rights; drafting also requires export permission.

| Tools | Arguments / result |
| --- | --- |
| `read_investment_inputs` | Exact `taskRef`; plan, required specialists, mandate, questions, documents and public records |
| `read_investment_source` | Exact `sourceRef`, code-point `offset`/`maxChars`; a page of the source |
| `read_investment_evidence` | `taskRef`, `evidenceRef`, `sectionId`, pagination; the original words, with the identity of the document |
| `cite_investment_evidence` | The same selection, a literal `quote`, optional occurrence; UTF-8 span and hash, computed by the backend |
| `get_context_source_metadata` | `sourceRef`, `operation` read/export; current permitted metadata without text |
| `make_investment_decision`, `calculate_bid_strategy`, `analyze_portfolio_fit` | Exact `taskRef`; metrics with the specialists' reviews and who approved them, the bid with the limit that binds, or the portfolio with its shares, with exceptions and conflicts. `investmentDecision` is always `nobody-has-decided` |
| `draft_investment_packet` | `taskRef`, work `revision`, `summary` and `observations`; canonical `work`/`investment` |
| `prepare_review` | Exact candidate `work,investment,context,evaluations`, expected previous digest or null |
| `get_review_status` | Optional scoped `reviewId`; durable current checkpoint |
| `record_investment_packet` | Exact `reviewId`, `packetDigest`, `grantId`; receipt of the private record |

Each observation has a `questionId`, a document, a section and the quoted words. The quote is the whole observation: Decision writes it as the statement. The `summary` is the only free text, and it is marked `unverified`. Decision finds the words, computes their UTF-8 span and SHA-256, and gives each observation its identity. If words are missing or appear more than once, the refusal says which observation is meant. A refused tool returns `success: false` with a `blocker`. Every document that a question requires needs a quote. An exact quote does not show that a conclusion is right.

## Separate human workflow

From the backend package, with `DECISION_CONFIG_FILE` selecting current operator/reviewer enrollment:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.txt
```

Inspection creates a new 0600 file, refuses overwrite/symlinks and prints only receipt metadata. Inspect the source bytes, assumptions, proposed observations, common work, context and installed evaluation evidence there. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. Choose `reject` or `approve` in the same command when appropriate.

A change request does not edit sources. Revise the actual operator exports/assumptions, issue current artifact/task revisions, redraft and prepare with the expected head. Approval is tied to the exact digest and current qualification/source/reviewer authority. A changed revision or revoked grant requires fresh review. The model tool list has no human approve/decide command.

Install qualification evidence with the role's `tests/eval/run_fixture_evals.py --packet ... --observed ... --evidence-directory ... --output ... --code-revision ...`, using the inspected packet and actual output. Configure the private verifier with Python executable, evidence directory, policy file, tested revision and `caseId: "control_base"`. See the employee [evaluation guide](../../../agents/investment-chair/docs/EVALUATIONS.md). The installed verifier rebuilds reports and binds exact output; a claimed passing label is insufficient.

`record_investment_packet` records the approved private packet once. Restart/retry returns the same receipt; it is a private record only. It commits no capital, makes no offer, certifies nothing and discloses nothing.
