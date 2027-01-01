# Import public ownership records

`import-public-data` fetches a table of ownership records that an agency publishes, checks it and writes one private table. A reviewer can then compare the agency's list with the chain that the instruments give. The ready example reads the owners of one federal offshore lease from the Bureau of Ocean Energy Management (BOEM).

**An agency's list is no instrument.** It says what the agency has on file. It changes no share, closes no gap in a chain and clears no title. A difference between the list and the instruments is a question for the land professional.

[Public data](../../../docs/public-data.md#leases-and-ownership) lists the sources that were tried, and their terms. Most onshore ownership is recorded by counties. Each county has its own access, fees and rules for automated use, so no county is connected: supply those instruments as an operator export.

## Import the owners of an offshore lease

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **Fetch the file once** and note its hash. BOEM writes it again every night, so do the next steps on the same day:

   ```sh
   curl -s https://www.data.boem.gov/Leasing/Files/LeaseOwnerRawData.zip | shasum -a 256
   ```

3. **Copy the example** [`import-lease-owners.json`](../examples/import-lease-owners.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | One entry for each file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.rows` | For a column, the values that a row may have. Put your lease number here |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   TITLE_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such tables.

`examine_ownership` then shows the rows as they were published, and beside each one what the same name holds here.

## How to read BOEM's owners

- **`ASSIGNMENT_PCT` is a percentage of a part of the lease.** `OWNER_ALIQUOT_CD` says which part: `1`, or a letter if the lease was divided. Add up one part at a time.
- **BOEM lists some owners twice.** On 24 December 2026, 262 of 3,551 rows repeated another row in every column. Added up as published, 115 of 1,836 parts came to 200% or more. Without the repeats, every part came to exactly 100%. The import drops a row only if all its published columns are the same.
- **It is not the whole story.** The table does not say how deep an interest goes, and it holds no royalty burdens.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | The agency lists no such lease. This is not proof that nobody owns it |
| `value_not_reported` | An amount is blank or not a number |
| `column_missing`, `invalid_table`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

## Checked with real data

On 24 December 2026 the built command fetched BOEM's file live and kept the four owners of lease G13964, one of which stands in the file twice. A second program counted the repeats and sums above. This shows that the path works. No land professional has judged the records or their use.
