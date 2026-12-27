# Import published pipelines

`import-public-data` fetches a table of pipelines that an agency publishes, checks it and writes one private table. A planner can then see what exists beside the supplied options. The ready example reads the pipeline segments that start in one offshore block from the Bureau of Safety and Environmental Enforcement (BSEE).

**A published pipeline is context.** It shows no free capacity, no access, no right of way and no price, and it is no map layer of your plan. Whether you can use one, its owner has to say.

[Public data](../../../docs/public-data.md#offshore-wells-plans-and-pipelines) lists the sources that were tried, and their terms.

## Import a table

1. **Read the publisher's terms** and decide whether your use is allowed. BSEE's [disclaimer](https://www.bsee.gov/site-page/disclaimer) says that its information is public and may be copied, asks to be named, and gives no warranty.
2. **Fetch the file once** and note its hash. BSEE writes it again often, so do the next steps on the same day:

   ```sh
   curl -s https://www.data.bsee.gov/Pipeline/Files/PipePermRawData.zip | shasum -a 256
   ```

3. **Copy the example** [`import-pipeline-segments.json`](../examples/import-pipeline-segments.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | The file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.table` | The name of the table in the archive, without its ending. BSEE's file holds two different ones |
   | `selection.rows` | For a column, the values that a row may have. Put your area and block number here |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   INFRASTRUCTURE_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such tables.

`read_infrastructure_inputs` then shows the rows, as they were published.

## How to read BSEE's segments

- **A pipeline has several segments.** `ORIG_…` and `DEST_…` say where one starts and ends. Filter by the start for one import and by the end for another, because a row has to match every filter.
- **`SEG_LENGTH` is in feet, and only the federal part,** say BSEE's [field definitions](https://www.data.bsee.gov/Pipeline/PipelinePermits/FieldDefinitions.aspx). On 26 December 2026, 407 of 19,616 rows had no length and 1,005 had zero. If a selected row has none, the import stops with `value_not_reported`.
- **`PPL_SIZE_CODE` is text.** Some rows have a range such as `06-08`.
- **`MAOP_PRSS`, the highest allowed pressure, is in the file too.** The definitions do not state its unit, and 3,378 rows are blank or zero, so the example leaves it out. A pressure limit is not a capacity.
- **A segment number is not unique:** 93 rows repeat one with other values.
- **The codes for status and product are not explained** on the pages that we could read. Do not guess them.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | The agency lists no such segment. This is not proof that there is none |
| `value_not_reported` | An amount is blank, hidden or not a number |
| `column_missing`, `invalid_table`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

## Checked with real data

On 26 December 2026 the built command fetched the file live (4.7 MB) and kept the three segments that start in Green Canyon block 782. A second program, written separately, kept the same three rows. No infrastructure engineer has judged the data or its use.
