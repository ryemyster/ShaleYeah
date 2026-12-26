# Import published prices

`import-public-data` fetches price series that the U.S. Energy Information Administration (EIA) publishes, checks them and writes one private file. A task cites that file next to the operator's own prices.

**A published average is not what the operator was paid.** It can give the benchmark, and it can help to explain a differential. The operator's realized price stays required, and the import cannot write one.

[Public data](../../../docs/public-data.md#prices-royalties-and-rates) lists the sources that were tried, and their terms.

## Import a series

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **Get a free key** at [eia.gov/opendata](https://www.eia.gov/opendata/register.php) and store it in a private file (`chmod 600`). It is sent in a header and never appears in the address, the file or the audit.
3. **Fetch each address once** and note its hash. `-g` keeps the brackets as they are:

   ```sh
   curl -sg -H "X-Api-Key: $(cat /absolute/private/eia-key)" "<address>" | shasum -a 256
   ```

4. **Copy the example** [`import-eia-series.json`](../examples/import-eia-series.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | One entry for each address, with its hash and the time when you fetched it. `locator` is the whole address, `evidence.uri` is the part before the `?` |
   | `units` of a source | EIA's unit, exactly as in the table below |
   | `usagePolicy` | The same one as in your [binding](EMPLOYEE_WORKFLOW.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The file's evidence ID, and where it is written. An existing file is never replaced |
   | `answers` | For each source, its frequency, how old its newest value may be, and the series in it |

5. **Build and run it.** `{"version": "0.1.0"}` is enough as the credential configuration when the key is in a file. See [manage keys](../../../docs/credentials.md) for a secret manager.

   ```sh
   pnpm build
   MARKET_IMPORT_FILE=/absolute/private/import.json \
   MARKET_CREDENTIAL_CONFIG_FILE=/absolute/private/credentials.json node dist/import-public-data.js
   ```

6. **Use it.** Copy what it prints into `sources` of your binding. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such files.
7. **Name the series in the mandate.** Only what the mandate names is used, see below. Its `asOf` has to be later than the import.

## Choose the series

| Series | Address below `https://api.eia.gov/v2/` | `eiaSeries` | `reportedUnit` | `basis` |
| --- | --- | --- | --- | --- |
| WTI at Cushing | `petroleum/pri/spt/data/` | `RWTC` | `$/BBL` | `spot-benchmark` |
| Henry Hub gas | `natural-gas/pri/fut/data/` | `RNGWHHD` | `$/MMBTU` | `spot-benchmark` |
| What producers of a state were paid for oil on average, by month | `petroleum/pri/dfp1/data/` | `F004008__3` for Colorado | `$/BBL` | `regional-average` |
| Heat content of gas delivered to consumers of a state, by month | `natural-gas/cons/heat/data/` | `NGA_EPG0_VGTH_SCO_BTUCF` for Colorado | `BTU/CF` | `heat-content` |

EIA's [route browser](https://www.eia.gov/opendata/browser/) has the names for the other states. Give the query a fixed last month, so that the same request gives the same answer. State prices and heat contents appear about three months late.

| Setting of the mandate | What it does |
| --- | --- |
| `benchmarkSeriesId` | The benchmark, from your own file or from an import |
| `regionalSeriesId` | Shows the regional average, and how far it is from the benchmark (`regionMinusBenchmark`) and from the operator's price (`operatorMinusRegion`). A month that is not published yet stays a gap, and blocks nothing |
| `heatContentSeriesId` | Converts gas prices in USD/Mcf that have no heat content of their own. The location has to be the same as the location of the price |

**Take the heat content of your own gas statement if you have one.** EIA's figure is for gas that consumers receive. Gas at a wellhead can hold much more or less energy, and the price per MMBtu changes with it. If the published figure was used, the packet says so.

## What stops an import

Nothing is filled in, and no file is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The answer changed since you noted the hash, for example after a correction. Look at it, then register the new hash |
| `source_unavailable` | No answer, or too many requests for your key |
| `price_not_reported` | EIA gives no number |
| `period_missing`, `period_not_ended`, `stale_prices` | A month is missing between two others, was still running, or the newest value is too old |
| `incomplete_response` | EIA has more rows than it sent. Ask for a shorter time |
| `unit_mismatch`, `frequency_mismatch`, `unknown_series`, `series_missing` | The answer is not what the configuration says |
| `configuration` | A source or a series is named twice or not at all, or heat content is labelled as a price |

**When you publish a result,** name EIA and the date. EIA [asks for that](https://www.eia.gov/about/copyrights_reuse.php).
