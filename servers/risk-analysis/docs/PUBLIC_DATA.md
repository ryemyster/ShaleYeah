# Import past events

`import-public-data` fetches a table of past events that an agency publishes as CSV, checks it and writes one private table. A risk in the register can then name it as evidence. The ready example reads the earthquakes near an asset from the U.S. Geological Survey (USGS).

**Past events are not probabilities.** The table says what was recorded. How likely a risk is, how severe it is and which loss is acceptable stay the risk owner's decisions. No number of the appraisal is taken from it.

[Public data](../../../docs/public-data.md#hazards-and-incidents) lists the sources that were tried, and their terms.

## Import the earthquakes near an asset

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **Write the address.** The [USGS guide](https://earthquake.usgs.gov/fdsnws/event/1/) explains it. Give it a fixed end date in the past, so that the same request gives the same answer:

   ```text
   https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=2014-01-01&endtime=2026-12-01&latitude=40.4&longitude=-104.6&maxradiuskm=100&minmagnitude=2&orderby=time-asc
   ```

3. **Fetch it once** and note its hash: `curl -s "<address>" | shasum -a 256`
4. **Copy the example** [`import-earthquakes.json`](../examples/import-earthquakes.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | One entry for each address, with its hash and the date when you fetched it. `locator` is the whole address, `evidence.uri` is the part before the `?` |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.rows` | For a column, the values that a row may have. The example keeps events that a person reviewed |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

5. **Build and run it:**

   ```sh
   pnpm build
   RISK_ANALYSIS_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

   A publisher that needs a key also needs `RISK_ANALYSIS_CREDENTIAL_CONFIG_FILE`. See [manage keys](../../../docs/credentials.md).

6. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. Name the same ID and revision in `evidenceRefs` of the risk that it supports.

`read_risk_inputs` then says how many events the table has, the first and the last day, and the lowest and highest value of each amount, so that nobody counts by hand.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The answer changed since you noted the hash. USGS corrects old events. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `value_not_reported` | An amount is blank or not a number |
| `no_rows` | No event matches. This is not proof that nothing happened: small events may be missing from the catalog |
| `column_missing`, `invalid_table`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

`evidence_revision_mismatch` comes later, from the server: a risk names another revision of the table than the one that you supplied.

## Checked with real data

On 24 December 2026 the built command fetched the address above live. It kept 19 of 19 events, with magnitudes from 2.0 to 3.2, the same as a second program. This shows that the path works. No risk professional has judged the area, the limits or the use of the events.
