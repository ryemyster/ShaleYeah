# Development backend architecture

The server is a deterministic tool backend for the employee's **Stand-alone Agent with Progressive Disclosure (Skills)** mode. It owns source authority checks, bounded exact planning and a role adapter around the installed durable EmployeeReviewWorkflow.

`development-packet.ts` validates plan/corpus/policy exports, sequences constrained alternatives and reconciles quotes/reported status. `development-service.ts` binds task/actor/source revisions, bytes, hashes, freshness, read/export rights and canonical common-work output. `employee-tools.ts` exposes bounded queries and two commands; actor identity comes from the host. `configuration.ts` loads private operator files and audit/qualification configuration. `source-hooks.ts` supports authorized normalized snapshots.

Async source retrieval, scanning, review and recording recheck current authority and input bytes before delivery. Review/record retries are exact and idempotent; changed, rejected, expired or revoked state cannot reuse approval. Human decisions are outside the model tool list.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.
