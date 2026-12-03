# Decision tools and human review

`createDecisionTemplate` and `DecisionServer` accept an InvestmentPacketService and optional InvestmentReviewWorkflow. `loadInvestmentBinding` supplies the private operator-file configuration. Hosted callers supply authenticated principals through the MCP execution context; model arguments cannot select a principal or credential.

The twelve tools are:

| Tool | Purpose |
| --- | --- |
| read_investment_inputs | Discover exact task, questions and authorized source revisions |
| read_investment_source | Read bounded pages of one exact permitted JSON export |
| read_investment_evidence | Read an original evidence section |
| cite_investment_evidence | Obtain an exact original UTF-8 quote/span/hash |
| get_context_source_metadata | Recheck current read/export permission without text |
| make_investment_decision | Compare the supplied specialist and mandate basis |
| calculate_bid_strategy | Reconcile declared price/cost/funding/bid limits |
| analyze_portfolio_fit | Compare declared before/after portfolio exposure |
| draft_investment_packet | Build canonical unreviewed work from cited observations |
| prepare_investment_review | Persist the exact private human-review checkpoint |
| investment_review_status | Read the current scoped review state |
| record_investment_packet | Record the exact currently qualified human-approved packet once |

Queries read current source bytes and rights. The commands prepare_investment_review and record_investment_packet change private review state. Approval is deliberately outside model tools. The local enrolled-human CLI reads `DECISION_CONFIG_FILE`:

```sh
node examples/review.mjs inspect REVIEW_ID NEW_PRIVATE_PACKET_FILE
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes PRIVATE_REASON_JSON
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST reject PRIVATE_REASON_JSON
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST approve PRIVATE_REASON_JSON
```

The reason file contains `{"reason":"Human explanation"}` and optional observed `humanReviewSeconds` and `corrections`. Inspect creates a new owner-only file and prints only safe references. Before approval and execution, configure the installed qualification guard for the exact inspected packet. Changed sources, policy, rights, context or qualification require fresh work and review. The private recording command is idempotent, and retained state survives restart.

Private packet recording authorizes retaining the exact advisory material for its enrolled owner. Investment or capital approval, binding bids and transactions, professional/legal/fiduciary conclusions, disclosure, publication and shared-memory promotion require separate authority. The optional Chief of Staff coordinates work and cannot approve these actions.
