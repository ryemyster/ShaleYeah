---
name: production-history-review
description: Check what a well's production history covers and whether it can carry a decline forecast. Use for questions about rates, volumes, units, dates, gaps, shut-ins, producing days or data quality.
metadata:
  version: "1.0.0"
---

# Review a production history

## Get the evidence

1. Call `read_forecast_inputs` with the exact task ID and revision.
2. If a call reports a blocker, give its `code` and what it means for the user. Do not try again
   unless the result says `retryable`, and do not describe what you could not read.
3. Call `read_forecast_source` only for a detail that the summary does not show. Follow
   `nextOffset`, and say so if you stopped early.

## Report

- For each well: its reference, the product, the rate unit, the first and the last observation, and
  how many there are.
- What the history holds. `instantaneous-rate` are measured rates. With `periods` in the result, the
  rates come from monthly volumes: say so, and name the first and last month used.
- Every month in `excluded`, with its reason in plain words:

  | Reason | Meaning |
  | --- | --- |
  | `shut_in` | No producing days |
  | `too_few_producing_days` | Fewer than the engineer's minimum |
  | `no_volume` | Producing days, but nothing of this product |
  | `not_reported`, `days_not_reported`, `volume_not_reported` | The report leaves it open |

- The operating basis and its limitations, as declared. They are the engineer's words, not a finding.

An excluded month is not zero production, and it is not a reason to estimate one. A yearly total does
not give months, and a lease total does not give a well.

## Finish

Say what the history can support and what it cannot. Several excluded months in a row, or a shut-in
near the end, can change what a decline means: point to them and leave the judgment to the engineer.
Never say why a well was shut in unless the evidence says it.
