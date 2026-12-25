# Legal backend architecture

The paired employee uses **Stand-alone Agent with Progressive Disclosure (Skills)**. This backend is an independently runnable deterministic MCP service. Its shared review business-state adapter enforces human decisions without becoming an agent reasoning loop.

`legal-service.ts` answers bounded questions about the matter, corpus and checklist of a task. The SDK's `TaskSourceService` below it verifies the exact bytes, the age and the current rights of each source, and again before an answer. `legal-memo.ts` validates the employee's proposed issues, exact quotations, provision-level declared applicability, required questions/document revisions and conflict retention. It derives canonical unreviewed work rather than a prewritten legal answer.

`employee-tools.ts` exposes ten fixed queries/commands. `configuration.ts` states what is particular to this role: its three source references, its scopes and its format. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people. The shared connector runtime is the only way to read a source. `import-regulations.ts` is the command that fetches federal regulations as documents.

`review-workflow.ts` says what is particular to this role. The SDK's `DraftedReviewWorkflow` rederives current work at prepare, approval and execution, binds all exact source/context/evaluation revisions, and rejects stale authority or replay. Installed qualification and an approval are required for recording. The approver is the enrolled legal reviewer, or a [policy](AUTONOMY.md) that the owner wrote. The source-date assertions and reviewer enrollment are operator-attested, not automated legal truth or license verification.

See [inputs](INPUTS.md), [integration](INTEGRATION.md) and the employee's [evaluation limits](../../../agents/legal-analyst/docs/EVALUATIONS.md).
