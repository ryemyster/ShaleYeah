---
name: las-quality-review
description: Check whether a LAS well log is complete and consistent enough for first-pass geology. Use for questions about data quality, coverage, missing samples, curves, units or depth range.
metadata:
  version: "1.2.2"
---

# Review the quality of a LAS well log

## Get the evidence

1. For one overall check, call `assess_geowiz_quality` with the approved source. Give a threshold
   only if the user named one.
2. To list curves, or when the log has many of them, call `process_geowiz_well_logs`. Follow its
   `cursor` until there are no more pages. Say so if you stopped early.
3. If the call reports an error, give its code and what it means for the user. Do not try to
   repair the file, and do not describe its contents.

## Report

- The well name, depth range, depth unit and number of rows, exactly as returned. Measured depth
  is not true vertical depth.
- The date and the age of the log (`sourceDate`). If it is more than a year old, say that tools and
  standards have changed since. Age alone does not make a measurement wrong.
- `completeness`, as the share of samples that are present. It says nothing about accuracy.
- Every curve that is empty, has missing samples, or declares no unit.
- Each warning code, in plain words.

`threshold` says only whether the log is complete enough for the share that the user asked for. A log
alone cannot measure accuracy: say that accuracy is unmeasured, also when the threshold is reached.
That is true of every log, so it is no reason against a first look. Do not say that the data is accurate or inaccurate.

## Finish

Say what the log can support, what it cannot, and what evidence would close each gap. If the well,
formation or operator is not named in the evidence, ask for it. A quality check is not a view on
the reservoir or an investment.
