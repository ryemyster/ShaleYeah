# Import published lease bids

`import-public-data` fetches the table of federal offshore leases from the Bureau of Ocean Energy Management (BOEM), checks it and writes one private table. An investment owner can then see what others bid for leases in the same area, beside the supplied price.

**A published bid is context.** It is what one company offered for one lease in one sale, at the prices and with the knowledge of that day. It is no value of your opportunity. Whether a lease is comparable, a specialist has to judge.

[Public data](../../../docs/public-data.md#offshore-lease-bids) lists the source and what was found in it.

## Import a table

1. **Read the publisher's terms** and decide whether your use is allowed. No terms were found on BOEM's data page on 28 December 2026.
2. **Fetch the file once** and note its hash. BOEM writes it again every month:

   ```sh
   curl -s https://www.data.boem.gov/Leasing/Files/lsetapefixed.zip | shasum -a 256
   ```

3. **Copy the example** [`import-lease-bids.json`](../examples/import-lease-bids.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | The file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.rows` | For a column, the values that a row may have. Put your area and the lease sales here |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   DECISION_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such tables.

`read_investment_inputs` then shows the rows, as they were published.

## How to read the table

The file has no column names. The import knows these columns from BOEM's [published layout](https://www.data.boem.gov/Main/HtmlPage.aspx?page=leaseData):

| Column | Meaning, as BOEM defines it |
| --- | --- |
| `LEASE_NUMBER`, `AREA_CODE`, `BLOCK_NUMBER`, `PLANNING_AREA` | Which lease, and where |
| `SALE_NUMBER` | The lease sale. Some have letters, such as `BBG1` |
| `LEASE_EFFECTIVE_DATE`, `LEASE_EXPIRATION_DATE`, `PRIMARY_TERM` | Year, month and day without separators, such as `20230701`; the term in years |
| `BID_AMOUNT` | What was offered for the lease |
| `BID_PER_UNIT`, `RENT_PER_UNIT` | The bid divided by the area, and the yearly rent for each unit of area |
| `INITIAL_AREA`, `CURRENT_AREA`, `AREA_MEASURE` | The area, in acres (`A`) or hectares (`H`) |
| `ROYALTY_RATE` | The royalty in percent |
| `MINIMUM_WATER_DEPTH`, `MAXIMUM_WATER_DEPTH`, `LEASE_STATUS` | BOEM's page gives no unit for the depths, and does not explain the codes for the status. Do not guess them |

- **It lists leases, and so only bids that won.** Lost and rejected bids are not in it.
- **613 of 31,721 leases have no bid.** If a selected row has none, the import stops with `value_not_reported`.
- **The dollars are those of the year of the sale.** Nothing is adjusted for inflation or for the oil price.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | BOEM lists no such lease. This is not proof that there is none |
| `value_not_reported` | An amount is blank or not a number |
| `column_missing`, `too_many_rows` | The selection names an unknown column, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

A line that is shorter than the layout is refused, so that no column is read from the wrong place.

## Checked with real data

On 28 December 2026 the built command fetched the file live (1.1 MB) and kept 172 leases of Green Canyon from the sales 257, 259 and 261. A second program, written separately, kept the same 172 rows. No investment professional has judged the data or its use.
