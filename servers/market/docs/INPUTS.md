# Inputs of a market task

All inputs are JSON files in one private folder. The [binding](EMPLOYEE_WORKFLOW.md#name-the-three-files) names them with their hash. The exact shapes are in [`market-scenario.ts`](../src/market-scenario.ts), and the [test fixture](../tests/fixtures/market-scenario-oracles.json) is a complete example with fictional prices.

| File | Holds |
| --- | --- |
| Mandate | Commodity, region, time of the analysis, required periods, target unit, age limits, and which series and scenarios count |
| Series | The operator's realized prices, and the benchmark if it is not imported |
| Assumptions | For each scenario: period, region, unit, benchmark price, differential and the reason |
| Published series, up to 13 | What the [import](PUBLIC_DATA.md) wrote. A price with the basis `realized` or `forward` is refused here |

## A series

| Field | Meaning |
| --- | --- |
| `basis` | `spot-benchmark`, `realized`, `forward`, `regional-average` or `heat-content` |
| `unit` | `USD/bbl`, `USD/MMBtu`, `USD/Mcf`, or `BTU/CF` for heat content |
| `retrievedAt`, `vintage` | When it was fetched, and when it was published. Without a publication time, only the time of fetching proves that a value was known |
| `heatContent` | For prices in USD/Mcf: the operator's own factor with its place and dates. It comes before a published one |
| `observations` | A value for each day or month. Zero and negative prices are kept |

No two series may have the same ID, in all files together.
