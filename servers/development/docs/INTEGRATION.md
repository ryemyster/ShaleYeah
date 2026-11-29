# Development tools and owner review

Actor identity comes from the host. Reads require current customer/asset/task/employee/source permission. Drafting requires export rights as well. Tool arguments cannot select files, credentials, another principal or approval authority.

| Tools | Arguments and result |
| --- | --- |
| `read_development_inputs` | Exact `taskRef`; current plan, source inventory, questions and policy |
| `read_development_source` | `sourceRef`, bounded code-point `offset`/`maxChars`; original JSON page |
| `read_development_evidence` | Task/evidence revisions, section and pagination; original project/plan section |
| `cite_development_evidence` | Same selection, literal quote and optional occurrence; UTF-8 byte span and hash |
| `get_context_source_metadata` | Source revision and read/export operation; current permitted metadata |
| `create_development_plan` | Task; full constrained alternatives and quoted scope |
| `estimate_project_timeline` | Task; dependency lower bound, constrained schedule, phases and milestones |
| `monitor_development_progress` | Task; attributed actuals/reports and supported per-option deviations |
| `draft_development_packet` | Task, work revision, proposal `{version,summary,observations}`; canonical work/development |
| `prepare_development_review` | Exact work/development/context/evaluations, expected previous digest or null |
| `development_review_status` | Optional scoped review ID; durable checkpoint |
| `record_development_packet` | Review ID, digest and grant; qualified exact private receipt |

An observation names observationRef, questionId, kind, statement and citations. All required questions and evidence revisions need coverage. Citation validity alone does not establish semantic planning correctness.

With `DEVELOPMENT_CONFIG_FILE` selecting enrolled operator/reviewer configuration:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes /absolute/private/reason.json
```

Inspection creates a new 0600 file and refuses overwrites/symlinks. Stdout contains receipt metadata. The separately enrolled owner inspects exact sources, assumptions, proposed observations, work/context and installed qualification. Reason JSON contains `reason` and optional measured `humanReviewSeconds`/`corrections`. Use reject or approve through the same separate CLI as appropriate.

A change request edits no source. Revise operator inputs, issue current source/task revisions, redraft and prepare against the expected head. Approval binds exact digest, current source rights/bytes, reviewer enrollment and installed qualification. Install current evidence using the employee's [evaluation workflow](../../../agents/development-planner/docs/EVALUATIONS.md). A claimed passing label cannot waive the verifier.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.
