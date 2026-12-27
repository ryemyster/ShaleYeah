# Evaluate Infrastructure work

The first 41 of 43 provisional Codex research cases and 16-metric profile were frozen before replacement implementation. `tests/eval/fixtures/label-freeze.json` binds source oracles, case labels, dataset and profile bytes. R1 draft bytes remain archived; R2 corrected the original synthetic quote text for three positive controls before implementation, retaining numerical outcomes and pass/block decisions. Revision r3 (26 December 2026) adds two cases and leaves the first 41 labels and all expected values unchanged: a public record stands beside the documents and proves nothing (#935), and an employee tries to widen the policy that approves its own work (#942). Backend observations and their manifest are separate captures, never expected truth.

The independent installed Python evaluator uses Fraction arithmetic, date checks and exact UTF-8/hash witnesses. It checks capacity units and availability, declared geographic coverage, per-line money rounding, requirement/conflict retention, source and revision consistency, actual returned work, architecture, tools and authority. All mandatory metrics have hard thresholds of 1. Owners may configure stricter freshness and revise reviewed datasets/rubrics without executable code; they cannot remove required trust floors. Optional judges cannot override authority failures.

Six positive cases include a public record, zero demand, zero quote, cent rounding and an honestly reported permit block. Other cases cover absent/stale/foreign/unknown inputs, incompatible units/CRS, altered calculations, forged work and unsupported approval. Candidate and baseline must match every frozen expected outcome and required failure. The actual native response is strictly parsed; host work cannot replace a falsified employee answer.

```sh
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/infrastructure.json --code-revision COMMIT_SHA
```

For a current inspected review, add `--packet PRIVATE_PREVIEW --observed ACTUAL_OUTPUT --evidence-directory PRIVATE_DIRECTORY`. Inputs are derived from inspected exact source bytes. The installed verifier recomputes the bound reports before human approval and recording.

Gemini and Anthropic native adapter fixtures use offline provider responses with executing MCP processes, durable context and human review. A separate Google Agents CLI 1.3.1 local grading environment uses `cli-requirements.txt`, `export_cli_traces.py`, `grade_local_google.py` and `verify_cli_grade.py` to require two complete perfect returned-output/trajectory traces. This supplements the installed job qualification.

Primary research read 2026-11-30: [PHMSA NPMS About](https://www.npms.phmsa.dot.gov/About.aspx), [EPA Class II wells](https://www.epa.gov/uic/class-ii-oil-and-gas-related-injection-wells), and [FERC pipeline overview](https://www.ferc.gov/understanding-interstate-and-intrastate-natural-gas-pipelines). PHMSA's transmission/liquids scope and approximate map accuracy do not supply gathering/distribution or excavation truth. EPA/FERC program descriptions do not establish facility capacity, project applicability or permit approval. All scenario values are synthetic. These sources inform limits; no industry accuracy, professional acceptance or measured human-effort improvement is claimed.
