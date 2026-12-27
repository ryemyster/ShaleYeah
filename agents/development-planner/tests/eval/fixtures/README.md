# Development research and observations

`source-oracles.json`, `case-labels.json`, the performance dataset and profile
were authored and frozen before replacement code. `label-freeze.json` binds their
exact bytes. These are provisional Codex research labels, independently grounded
in synthetic arithmetic and the official GAO Schedule Assessment Guide narrative;
they are not professional planning validation or an oilfield benchmark.

The general method basis is GAO-16-89G (2015-12-22), official product page and PDF,
retrieved 2026-11-24. Printed pages 57–61 discuss resource leveling and documented
assumptions; pages 121–122 discuss updates from actual status. No figure or table
values were used. See the [evaluation guide](../../../docs/EVALUATIONS.md).

`observed-packet.json` and `observed-variants.json` are actual backend captures.
`provider-proposal.json` is an authored offline model proposal. The scripted model
sends only its words, and the backend finds each quote; final employee
output must come from the actual successful draft tool result. The separate
`observations-manifest.json` binds these captures, which never define gold truth.
Do not update frozen labels to accommodate implementation output.

Revision r2 (26 December 2026) adds two labels: a public record that stands beside the documents (#925), and an employee
that widens the policy that approves its own work (#932). The earlier labels, sources and expected values are unchanged.
