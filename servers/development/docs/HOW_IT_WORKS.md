# Development analysis and review

Start with the exact authorized task and three exports: plan, corpus and policy. The inventory and upstream forecast/cost revisions must agree. Missing required facts produce explicit exceptions.

`create_development_plan` constructs alternatives by placing the next dependency-ready activity in the earliest feasible slot under the supplied priority. It counts prior reservations and concurrent resource demand, respects readiness windows and the horizon, and retains known infeasible alternatives. This bounded method does not prove a global optimum. `estimate_project_timeline` returns the dependency-only lower bound, constrained activity dates, phases and milestones. A parallel phase span is elapsed time, rather than the sum of activity durations.

Quoted activity/resource/fixed/project-day quantities use exact rational arithmetic. Each line rounds half-up to cents, then rounded lines sum. The total covers only the required supplied quote scope. `monitor_development_progress` preserves dated reported activity values and safety/quality reports. Date differences and completed-activity quoted-cost differences are calculated only where the necessary facts exist. Overall project completion, full actual project cost, time-phased budget variance and compliance are not inferred.

The employee reads the original sections that it needs, and writes observations and questions with quoted words. `draft_development_packet` finds each quote, computes its position and hash, checks that every question and required document is covered, and returns `work` and `development`. An asset owner inspects exactly this revision. Changed sources, enrollment, policy or qualification invalidate an earlier approval. [Published permit dates](PUBLIC_DATA.md) stand beside the documents and change nothing.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.
