# Using Risk Analysis
A trusted host may construct `RiskAssessmentService`, `RiskReviewWorkflow` and `RiskAnalysisServer` using installed package exports. Supply current task/source authority callbacks and a scanner. No tool argument selects identity, endpoint, credential, verifier or output path.

## Operator files
`loadRiskBinding` (in `dist/configuration.js`) reads an owner-only binding file. All file paths are absolute. The private state directory and audit file belong to the current operating-system account. The binding includes:
- `version: "0.2.0"`, `sourceAuthority: "operator-attested-export"`, qualification mode and event correlation;
- canonical task, `registerSourceRef`, `policySourceRef`, `scenariosSourceRef`;
- `connectorConfiguration`: the [three files](INPUTS.md#name-the-three-files), and who may read them until when;
- `sourceOperations`: `read` lets the employee look at a source, `export` lets it use the source in a draft and a review;
- enrolled `localOperator`, scanner `sensitiveFiles`, freshness limit, private directory and audit path;
- optional `review` with exact policy, enrolled `localReviewer`, a host-selected `qualificationConfigFile` and [approval policies](AUTONOMY.md), which are off by default.

The task's inputs must match all three exact source references. The grant, the three source references and the review policy may change while the server runs, and count at once. Any other change stops it until it is started again. Changing byte identity or required authority invalidates earlier results. Start a new bound revision for changed sources. See [schemas and limits](INPUTS.md).

## MCP calls
`compare_risk_scenarios` takes `{taskRef: {id, revision}, modelIds}`. One name calculates one model, and none every declared one. `read_risk_inputs` lists them, and the task binds the exact file that defines them; a draft adds its work `revision`. The tools for reading return [rounded values in words](INPUTS.md#what-the-tools-show); source text is paged separately. The selected MCP profile is 2026-07-28.

## Enrolled human review
The host calls `prepare_review` with exact work, risk, context, evaluation references and expected current head. The backend rederives work and sources; claimed eval labels cannot replace installed qualification.

From the package directory, with `RISK_ANALYSIS_CONFIG_FILE` set:
```sh
node examples/review.mjs inspect REVIEW_ID NEW_PRIVATE_PACKET_FILE
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes PRIVATE_REASON_FILE
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST reject PRIVATE_REASON_FILE
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST approve PRIVATE_REASON_FILE
```
Inspection writes a new owner-only packet file. The private reason file holds your reason as plain text. A second private file with `{"humanReviewSeconds": 90, "corrections": 1}` is optional; the scorecards use it. `outcomes NEW_PRIVATE_FILE` lists the decisions for them. The enrolled human must inspect the exact policy, sources, assumptions, work and context before deciding. Source changes require fresh work and review; decision prose cannot waive blockers.

Approval and execution both require a host-selected installed verifier bound to packet digest, work hash, scope, task and product revision. The raw mathematical packet remains immutable and unreviewed; the separate human decision records approval of the exact private action. Neither produces a compliance certificate or capital authority.

After approval, the employee's fixed record operation revalidates authority and saves once. Restart reads the durable checkpoint; replay returns the same record. Missing qualification, changed policy, retired review or revoked sources block execution.

## Other sources and tools
Vendor-native API mapping, paid access and redistribution rights require separate evidence. Compatible external-tool fixtures qualify argument/transport/result mapping only.

Licensed inputs require an authorized operator export or internal normalization path with the applicable usage policy and license notes. The local operator attests those upstream rights; a credential reference does not establish vendor permission. No named paid connector is qualified by this package.
