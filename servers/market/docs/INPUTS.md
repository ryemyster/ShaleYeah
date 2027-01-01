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

## What the tools show

`read_market_inputs` and `calculate_market_scenarios` return the same results in names and words, and the first one also what each series is. The draft holds every exact value, and only the draft is reviewed.

| Value | How it is shown |
| --- | --- |
| Prices | One sentence for each period: what the operator was paid, and how much less or more that is than the benchmark and the regional average. Two decimals for oil, three for gas |
| Averages | The average price of the operator, and the average difference to the benchmark. With a missing price there is none, and the sentence names the period |
| Others in the region | Whether they were paid the same, in how many periods more or less, and the periods without a published average |
| Converted gas | The price as it was reported, and whose heat content was used |
| Scenarios | What each one assumes, its price, the operator's reason, and how the assumed difference compares with the measured one |
| What nobody knows | Why the prices differ, which scenario is likely, what another price would give, and whether to hedge, sell or buy |
| What is wrong | Each reason why a price or a scenario does not count, in words and with its code |
