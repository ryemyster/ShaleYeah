# Research evaluation

The files are in `tests/eval` and `tests/eval/fixtures`. The first 29 of 31 cases are independently authored, provisional Codex starter labels under issue #688's explicit maintainer authorization. They were frozen before replacement implementation. They test source fidelity, coverage and authority for the declared synthetic records; they are not an industry-accuracy benchmark, actual operator validation or professional acceptance.

`source-oracles.json` contains original synthetic records, declared fixture dates, policy and independently specified UTF-8 witnesses. Its primary-method references were checked on 29 November 2026: [EIA API documentation](https://www.eia.gov/opendata/documentation.php), [SEC EDGAR access](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data), the [retired TWIP page](https://www.eia.gov/petroleum/weekly/) and [RRC research inventory](https://www.rrc.texas.gov/resource-center/research/). These explain source metadata, dates, corrections, access and coverage limits. No table values, raw primary download or real operator dataset is represented as captured here.

`case-labels.json` separates expected control/edge/capability behavior from later observed output. The hash-bound dataset and profile use the installed evaluator registry. Unknown or unavailable metrics cannot be treated as a pass.

The count disagreement is intentional: preserve each attributed report; do not infer consensus, confidence or independent corroboration from source count. Unknown dates stay unknown. Source instructions grant no access or review rights. Complete multi-byte quotes remain valid; surrogate-only fragments and incorrect byte spans fail the witness.

Revision r2 (28 December 2026) adds two cases and leaves the first 29 labels and all expected values unchanged: a published document is quoted like the supplied ones (#945), and an employee tries to widen the policy that approves its own work (#952). Every case now expects the draft tool, because `check_research_coverage` replaced the two tools that the cases named before.

`label-freeze.json` binds the exact four authoring files. Later backend captures, native traces and observations belong in a separate observation manifest and cannot redefine gold truth. A reviewed label/config revision must preserve previous results and explain the changed rationale. Optional model judges cannot edit labels or override contract/authority floors. The eighty-percent aspiration is not a measured result or promotion threshold.

Configured source-faithfulness also requires the independently authored expected excerpts and question/source locations from the frozen witness IDs. A literal but irrelevant quote cannot replace those targets. The trusted evaluation host supplies these references; model and backend output cannot supply their own gold answers.
