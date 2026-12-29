# Import published wells

`import-public-data` fetches a table of wells that an agency publishes, checks it and writes one private table. An approved rule can then compare your own list with it: the depth, a date, or whether a well is there at all.

**A difference is a question for the owner of the data, and no verdict.** The agency's record can be the older or the wrong one.

[Public data](../../../docs/public-data.md#offshore-wells-plans-and-pipelines) lists the source and what was found in it.

## Import a table

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **Fetch the file once** and note its hash. BSEE, the federal agency for offshore safety, writes it again every day:

   ```sh
   curl -s https://www.data.bsee.gov/Well/Files/BoreholeRawData.zip | shasum -a 256
   ```

3. **Copy the example** [`import-public-wells.json`](../examples/import-public-wells.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | The file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.rows` | For a column, the values that a row may have. Put your area and block here |
   | `selection.columns`, `selection.units` | What to keep, and the units of the depths. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   QA_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. Then name it as `referenceSourceId` of a rule, and say in `sources` of the [rules](INPUTS.md#name-the-data) where its columns are.

[`rules.json`](../examples/rules.json) has such a rule for the measured depth.

## What to know about the table

- **API numbers have 12 digits.** Your list has to write them the same way. QA translates none.
- **Some depths are withheld.** They stand as `*****`. QA keeps such a well and treats its depth as unknown, so a comparison with it is untested.
- **A well can have several boreholes.** Each has its own number, so compare boreholes and not wells.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | No well matches the selection. This is not proof that there is none |
| `column_missing`, `too_many_rows` | The selection names an unknown column, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

## Checked with real data

On 28 December 2026 the built command fetched the file live (3.5 MB) and kept 1,723 finished boreholes of Green Canyon. QA then compared a list of 1,701 boreholes with it. The list was made from the same table, with six mistakes put in on purpose. QA and a second program, written separately, found the same: one repeated number, one empty depth, one depth that differs by more than 25 ft, three that cannot be compared, and 25 published boreholes without a depth. No data professional has judged the rules or their use.
