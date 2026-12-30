---
name: report-source-review
description: Say which reviewed work there is, what it states and what is open. Use for questions about a value in the sources, who prepared or approved something, what is measured, assumed or unknown, whether sources disagree, or how old the evidence is.
metadata:
  version: "1.0.1"
---

# Review the sources of a report

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call `read_report_inputs`. It lists the reviewed work with its `sourceId`.
2. For a question about a value, call `read_reviewed_work` for each source that can have it.
3. For a question about disagreement, gaps or age, call `check_report_sources`.
4. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.

## Report

- **Each value** with its unit, its basis and the employee who prepared it. `measured` and `assumed` are different things:
  name the assumption with an assumed value. A zero is a value.
- **Unknown** comes with its `reason`. Do not replace it with a confidence or with a value of another source.
- **Approved by:** `person` means that a reviewer looked at the work, and `policy` that nobody did. Neither makes a value right.
- **Conflicts:** give both values and both sources, and choose none. Only findings with the same ID are compared. Without a
  conflict, say neither that the sources agree nor that they do not: nobody has compared the works as a whole.
- **Old evidence:** give the date and the age from the result, and the limit that the owner set.

## What belongs to somebody else

What a value means, the specialist who prepared it has to say. A correction needs new work and a new review there. Whether to
invest, only the people who decide about it can say.
