---
name: development-schedule-review
description: Explain when the activities, phases and milestones of the supplied development options start and end, what delays them, what they cost and whether they fit the budget. Use for questions about the schedule, timeline, critical path, rigs, permits, budget, or a comparison of options.
metadata:
  version: "1.1.0"
---

# Review the options and their schedules

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `create_development_plan` for the options with schedule, costs, budget and blockers.
   - `estimate_project_timeline` for activities, phases and milestones without the costs.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.

## Report

- One line for each option, with its label and `status`. `infeasible` is a result: name each blocker in plain words.
- **Dates.** Give `startDate` and `finishDate` as returned, with the number of days beside them. Day 0 is the start of
  `calendar.anchorDate`. `dateMeaning` says how to read a finish. Never work out a date: where it is `null`, it is unknown.
- `finishDayExact` and `finishDate` are the end of an option. `precedenceLowerBoundDays` is the end if there were enough rigs and no waiting
  for permits. If the two differ, resources, permits or bookings cause it.
- `precedenceCriticalPathActivityIds` follows from the order of the activities alone, and not from the rigs.
- `spanDaysExact` of a phase runs from its first start to its last end. It is not the work added up.
- **Method.** The activities are placed in the operator's order of priority, each as early as it fits. Another order could
  end earlier. So never call a schedule optimal or the shortest.
- **Costs.** `totalFormatted` is the sum of the quoted lines, each rounded to cents. `excessExact` is what lies above the
  budget. It is no complete cost of the project and no approval of money.

## When `exceptions` is not empty

Give the exceptions before the dates. With an exception, no option is scheduled at all: say so. The skill
`development-progress-review` explains each code.

## A question with another value

If someone asks "what if we had a third rig", say that no tool calculates it: the operator has to supply that option. Do
not work it out.

## Finish

Say that the schedule follows from the durations, rigs, permits and quotes that the operator supplied, and that the asset
owner chooses. Do not recommend an option.
