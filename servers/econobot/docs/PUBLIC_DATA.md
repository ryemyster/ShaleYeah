# Import published data

`import-public-data` fetches data that a government publishes, checks it and writes one private table. The
Economist can then cite what the market paid, or what federal leases really earned, next to the assumptions
of a scenario.

**Published data is not an assumption.** It says what happened. Which prices, costs and terms a scenario assumes
stays the operator's decision, and `priceDeckRef` still names the operator's own deck.

| Kind | Reads | Ready example | Key |
| --- | --- | --- | --- |
| `eia-prices` | Spot prices from the U.S. Energy Information Administration (EIA) | [`import-eia-prices.json`](../examples/import-eia-prices.json) | Your own free key |
| `csv-table` | Chosen rows and columns of any published CSV table, such as federal oil and gas sales with royalties and allowances | [`import-federal-sales.json`](../examples/import-federal-sales.json) | None |

[Public data](../../../docs/public-data.md#prices-royalties-and-rates) lists the sources that were tried, and their terms.

## Import a source

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **For EIA, get a free key** at [eia.gov/opendata](https://www.eia.gov/opendata/register.php) and store it in a
   private file (`chmod 600`). It is sent in a header and never appears in the address, the table or the audit.
3. **Fetch the file once** and note its hash. `-g` keeps the brackets in the address as they are:

   ```sh
   curl -sg https://revenuedata.onrr.gov/downloads/federal_sales.csv | shasum -a 256
   curl -sg -H "X-Api-Key: $(cat /absolute/private/eia-key)" "<address>" | shasum -a 256
   ```

4. **Copy the example** to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | One entry for each address, with its hash and date. `locator` is the whole address, `evidence.uri` is the part before the `?` |
   | `units` of a source | The columns with amounts, and their units |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection` | What to keep, see below |

5. **Build and run it.** `ECONOBOT_CREDENTIAL_CONFIG_FILE` is needed only with a key, and `{"version": "0.1.0"}` is
   enough when the key is in a file. See [manage keys](../../../docs/credentials.md) for a secret manager.

   ```sh
   pnpm build
   ECONOBOT_IMPORT_FILE=/absolute/private/import.json \
   ECONOBOT_CREDENTIAL_CONFIG_FILE=/absolute/private/credentials.json node dist/import-public-data.js
   ```

6. **Copy what it prints** into `sources` of your [scenario configuration](EMPLOYEE_INPUTS.md). Add its ID and
   revision to the inputs of the task, and its ID to `sourceIds` of the grant.

## Choose prices from EIA

| Price | Address below `https://api.eia.gov/v2/` | `series` | `reportedUnit` |
| --- | --- | --- | --- |
| WTI at Cushing | `petroleum/pri/spt/data/` | `RWTC` | `$/BBL` |
| Brent | `petroleum/pri/spt/data/` | `RBRTE` | `$/BBL` |
| Henry Hub gas | `natural-gas/pri/fut/data/` | `RNGWHHD` | `$/MMBTU` |

The query is in the example. Give it a fixed last month, so that the same request gives the same answer.

| Setting | Meaning |
| --- | --- |
| `frequency` | `daily`, `monthly` or `annual` |
| `reportedUnit`, `currency`, `unit` | The unit exactly as EIA writes it, and what it means, for example `USD` and `bbl` |
| `maxObservationAgeDays` | How long ago the newest price may have ended |

A price below zero is kept, because it can be real: WTI closed at -36.98 dollars on 20 April 2020. For daily prices
a missing day is not an error, because markets have holidays.

## Choose rows from a table

| Setting | Meaning |
| --- | --- |
| `rows` | For a column, the values that a row may have. A row has to match every column that you name |
| `columns` | What to keep, in this order |
| `units` | The kept columns with amounts, and their units. The source declares the same ones |

In ONRR's federal sales, `Sales Volume` is in barrels for oil and NGL and in mcf for gas, so import one of them at a
time. The amounts are totals of all federal leases in a state, not one lease's price or royalty.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash, for example after a correction. Look at it, then register the new hash |
| `source_unavailable` | No answer, or too many requests for your key |
| `price_not_reported`, `value_not_reported` | The publisher gives no number |
| `period_missing`, `period_not_ended`, `stale_prices` | A month or year is missing between two others, was still running, or the newest price is too old |
| `incomplete_response` | EIA has more rows than it sent. Ask for a shorter time |
| `column_missing`, `no_rows`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch`, `frequency_mismatch`, `unknown_series`, `series_missing` | The answer is not what the selection asks for |

**When you publish a result,** name the publisher and the date. EIA
[asks for that](https://www.eia.gov/about/copyrights_reuse.php).
