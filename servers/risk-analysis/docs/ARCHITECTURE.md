# Risk Analysis architecture
This independent tool backend separates source truth, mathematical appraisal and business authority.

- `risk-service.ts` appraises the three required sources of the task and describes any past events. The SDK's `TaskSourceService` validates exact bytes and metadata, checks current read/export authority and rechecks it at delivery.
- `joint-scenarios.ts` validates domain inputs and calculates complete joint states. This pure helper grants no access or approval.
- `observed-evidence.ts` says what a table of past events holds. `import-public-data.ts` is a separate command that fetches such a table live; the running server never opens a network connection to a publisher.
- `review-workflow.ts` says what is particular to this role. The SDK's `DraftedReviewWorkflow` rederives exact work/risk, binds retained context and requires all trust gates.
- `employee-tools.ts` exposes bounded MCP operations with host identity, cancellation and deadlines.
- `configuration.ts` states what is particular to this role: its three source references, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people. The shared connector runtime is the only way to read a source.

Contracts/source profiles, connectors and SDK helpers are declared installable dependencies. The backend imports no employee source. Independent MCP clients can use it directly. The agent's ADK runtime, providers, private context and reasoning remain in its own package.

The executing backend enforces approval of the exact revision and installed job qualification before private recording. The approver is the enrolled risk owner, or a [policy](AUTONOMY.md) that the owner wrote. Requested changes, rejected or superseded packets, revoked source rights, changed policy, replay and unsafe content are checked in code. Required gates cannot be removed from review configuration.

The local source authority is an operator-attested export: it checks the supplied bytes, rights and task binding, while the operator attests upstream sharing/review. It does not independently certify upstream professional truth or vendor rights.
