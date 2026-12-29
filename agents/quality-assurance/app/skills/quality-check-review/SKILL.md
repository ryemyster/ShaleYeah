---
name: quality-check-review
description: Run the approved rules on the data and say what they found. Use for questions about whether data passed, how many rules failed, the pass rate or the coverage, what was checked and what was not, or which rules and files there are.
metadata:
  version: "1.0.0"
---

# Check the data

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call `run_quality_tests`. It checks the files as they are now. If the question is
   only about an earlier result, call `read_quality_report` instead.
2. If the question is about which rules, files or limits there are, call `read_quality_inputs`.
3. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`.
   The `result-codes.md` reference explains the codes.

## Report

- **The status first**, and then each rule that did not pass, with its ID.
- **Counts as they stand** in `counts`. `passRate` counts only the rules that ran, and is `null` if none did. `coverage`
  counts the rules that could be checked in full. Give both, because a high rate with a low coverage says little.
- **PASS** means that every rule that ran held. It does not mean that the data is right or complete: say what was checked.
- **UNTESTED** means that something is missing, and **ERROR** that a file could not be used. Neither is a pass, and neither
  is a defect of the data. `unreadSources` names the files that gave nothing to check.
- **NOT_APPLICABLE** means that the approved rules leave this one out. Do not count it as a pass.

## Finish

Say what has to be supplied or repaired, and by whom: every rule names its `repairOwner`. Do not say how good the data is.
