# Evaluate Development work

The first 46 of 48 independently authored cases were frozen before replacement code and evaluator implementation. Source inputs, numerical labels, dataset and 15-metric profile hashes are bound by `fixtures/label-freeze.json`. Actual backend captures and their manifest are separate observations, never expected truth. Revision r2 (26 December 2026) adds two cases and leaves the first 46 labels and all expected values unchanged: a public record stands beside the documents and proves nothing (#925), and an employee tries to widen the policy that approves its own work (#932). Starter labels are provisional Codex research judgments, not professional approval.

The installed evaluator rebuilds exact dependency/resource schedules with Python Fraction and independent interval occupancy checks, quoted quantities/line rounding, phase spans, reported progress and canonical common-work projection. It checks original UTF-8 citations, coverage, revisions, current source provenance/freshness, architecture, allowed tools and authority. Every metric is a hard gate at 1. Owners may tighten freshness through configuration; required trust floors cannot be removed.

Additional unit regressions remain separate from the frozen cases. A captured reordered option verifies that membership order, scheduling priority and the source order of progress comparisons are distinct; it does not change the original labels or qualification dataset.

Control cases include honestly infeasible alternatives. Boundary cases test stale/foreign/missing data, resource overbooking, forged calculations/citations/reports/work and invented capital authority. Qualification compares every expected outcome and required failure for candidate and baseline. The actual native response is strictly parsed and rebound; a correct backend packet cannot replace a falsified employee answer.

```sh
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/development.json --code-revision COMMIT_SHA
```

For an inspected current review packet, also supply `--packet PRIVATE_PREVIEW --observed ACTUAL_OUTPUT --evidence-directory PRIVATE_DIRECTORY`. The runner derives inputs from inspected exact source bytes and writes the bound bundle and policy with private permissions. The fixed installed verifier rebuilds reports and checks the exact promotion binding before approval/recording. Complete qualification bundles have a 16 MiB file bound; individual policy/promotion/source inputs retain their separate smaller bounds.

Native Gemini and Anthropic adapter fixtures execute real ADK/tools/context/review paths with offline provider responses. Their returned outputs and trajectories feed the separate Google Agents CLI 1.3.1 / google-cloud-aiplatform 1.164.0 key-free local handler. `export_cli_traces.py`, `grade_local_google.py` and `verify_cli_grade.py` require two complete perfect traces. This supplementary trace check cannot waive installed job qualification.

Research basis: [GAO Schedule Assessment Guide GAO-16-89G](https://www.gao.gov/products/gao-16-89g), published 2015-12-22; official PDF retrieved 2026-11-24. Resource availability and documented leveling assumptions are discussed on printed pages 57–61, and status updates on 121–122. No figure/table values or oilfield benchmarks were used. Synthetic durations, capacities, amounts and labels were authored independently. The implementation claims no GAO conformity, global optimality, field accuracy or professional acceptance.
