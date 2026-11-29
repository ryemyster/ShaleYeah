# Supply Development inputs

Provide three UTF-8 JSON exports through current operator-file source contracts or an authorized normalized snapshot hook. Exact input schemas are exported by `servers/development/src/development-packet.ts`.

| Export | Required content |
| --- | --- |
| Plan | Project/plan/inventory/forecast/cost revisions; as-of date and elapsed-day anchor; budget/currency and horizon; activities, durations, predecessors, demands, phases and completion milestones; option membership, supplied priority/resource-set/constraint references; questions and required evidence |
| Corpus | Original attributed document sections; reviewed inventory and forecast well scope; resource availability windows and prior bookings; quoted rates with units and basis; reported readiness windows; dated activity actuals and safety/quality metrics |
| Policy | Exact project/plan scope; required activity/well/phase/rate/constraint coverage per option; required actuals and metrics; currency, line rounding, generation method and declared conflicts |

Dates use `YYYY-MM-DD`. Planning units are `elapsed-day`; resource counts are integers and decimal inputs are bounded strings. Windows are half-open, so a booking ending on day 5 does not occupy day 5. A constraint marked operator-reported-ready is a planning assertion, not a permit or execution authorization. Known blocked constraints can establish an infeasible option. Unknown required readiness blocks qualification.

Original sections carry project/plan identity and evidence revisions. Normalized source claims remain operator-attested; citation identity does not validate their engineering meaning. Activity cost reports and safety/quality metrics are attributed reports, not independently verified facts. Optional missing reports remain unreported.

The bounded backend accepts up to 64 activities,16 options and 256 option/activity slots, with at most 512 calendar boundaries and 250000 charged planning work units. The source layer also limits bytes, record sizes and freshness. Oversized planning returns `planning_limit`; split or simplify the supplied scope before retrying. It never silently returns a partial feasible plan.

Operator files and normalized offline snapshot hooks are implemented. Authorized CSV, spreadsheet, schedule or commercial planning exports need an explicit normalization/review step into this schema. No native Quorum adapter or paid-data entitlement is implied.
