# Integrate Infrastructure MCP

Configure current task, plan/corpus/policy source references, private source files or snapshot hooks, current read/export rights and authenticated principal. `loadInfrastructureBinding` reads the operator-owned private configuration; sources are revalidated before and after asynchronous work. `createInfrastructureSnapshotHook` accepts authorized normalized public/internal/licensed snapshots with exact source/adapter identity. Offline fixtures verify the hook; paid access remains unverified.

| Tool | Purpose |
| --- | --- |
| `read_infrastructure_inputs` | Discover exact task/project/plan and required source/question coverage |
| `read_infrastructure_source`, `read_infrastructure_evidence` | Read bounded Unicode-code-point pages of exact permitted source/section revisions |
| `cite_infrastructure_evidence` | Return an exact quote with UTF-8 byte span and SHA-256; repeated matches need an occurrence |
| `get_context_source_metadata` | Recheck current read/export rights without source text |
| `plan_pipeline`, `size_facilities` | Compare supplied peak/available capacity and declared layer coverage |
| `estimate_costs`, `assess_compliance` | Reconcile supplied quote lines and requirement/conflict states |
| `draft_infrastructure_packet` | Validate the model's literal cited observations and return canonical unreviewed work/infrastructure |
| `prepare_infrastructure_review`, `infrastructure_review_status` | Bind and recover exact private source/work/context/qualification review |
| `record_infrastructure_packet` | Recheck installed qualification and the separately enrolled human grant; record once |

The four planning views accept `{"taskRef":{"id":"TASK_ID","revision":"TASK_REVISION"}}`. The draft also requires `revision` and `proposal:{version,summary,observations}`. Each observation has `observationRef`, `questionId`, `kind:"source_reported"`, a statement equal to its one original quote, and `citations`. Cover every question's required evidence revisions.

The enrolled human CLI is separate from model tools:

```sh
INFRASTRUCTURE_CONFIG_FILE=/private/binding.json node examples/review.mjs inspect REVIEW_ID NEW_PRIVATE_PREVIEW_FILE
INFRASTRUCTURE_CONFIG_FILE=/private/binding.json node examples/review.mjs decide REVIEW_ID PACKET_DIGEST approve PRIVATE_REASON_JSON
```

The decision can also be `request_changes` or `reject`. Changes require fresh source/policy revisions and drafting; old grants cannot approve new assumptions. Approval requires exact current installed qualification. The CLI creates previews exclusively with private permissions and never accepts reviewer identity from model arguments.

Private packet recording grants no final route or layout, construction or field execution, procurement or capital approval, ROW or commercial commitment, permit/safety/legal certification, publication, shared-memory promotion or professional authority. Those decisions remain with the qualified human owner.
