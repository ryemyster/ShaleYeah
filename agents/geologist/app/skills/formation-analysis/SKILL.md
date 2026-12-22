---
name: formation-analysis
description: Review the measurements of a LAS well log for a named formation or interval. Use when asked to analyze a formation, interpret a log, or give porosity, pay, permeability, TOC or maturity.
metadata:
  version: "1.0.0"
---

# Review a log for a formation

## Get the evidence

1. Call `analyze_geowiz_formation` with the approved source. Pass the formations the user named in
   `formations`. Give `formation_name` or `formation_id`, never both.
2. Pass `density_assumptions_json` only if the user or the task gave both densities, their unit and
   the basis for them. Otherwise leave it out, so that Geowiz uses the values in the log's header.
3. Pass `review_confidence_json` only if a person stated a confidence and its basis.

## Report

- Lead with observations: each relevant curve with its range, mean, unit and missing samples. Cite
  the `evidenceId`.
- Give `densityPorosity` only if it is returned. Call it apparent and uncalibrated, and state the
  densities and basis it used. Report any values outside 0 to 1. Do not hide or adjust them.
- A formation name in the request is a label. It does not show that the formation is present.
- `netPay`, `porosity`, `permeability`, `toc`, `maturity` and `targets` are returned as unknown.
  Say so for each one the user asked about. Read the `missing-evidence.md` reference to say what
  would establish it.
- `synthesis` is an unreviewed note from a model. If you use it, say that. If its status is
  `unavailable`, `invalid_output` or `not_configured`, say that the note is missing.

## Finish

State that the result is unreviewed. If the user wants to keep it, use the `review-preparation`
skill.
