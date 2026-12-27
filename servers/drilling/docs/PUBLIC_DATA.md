# Import published offset wells

`import-public-data` fetches a table of wells that an agency publishes, checks it and writes one private table. An engineer can then compare the supplied offsets with depths and dates that were really reached. The ready example reads the wells of one offshore block from the Bureau of Safety and Environmental Enforcement (BSEE).

**A published well is another well.** It adds no offset, hazard, cost or day to your design. Whether it applies, your engineer decides, and the operator then supplies it as an offset.

[Public data](../../../docs/public-data.md#offshore-wells-plans-and-pipelines) lists the sources that were tried, and their terms.

## Import a table

1. **Read the publisher's terms** and decide whether your use is allowed. BSEE's [disclaimer](https://www.bsee.gov/site-page/disclaimer) says that its information is public and may be copied, asks to be named, and gives no warranty.
2. **Fetch the file once** and note its hash. BSEE writes it again often, so do the next steps on the same day:

   ```sh
   curl -s https://www.data.bsee.gov/Well/Files/BoreholeRawData.zip | shasum -a 256
   ```

3. **Copy the example** [`import-offset-wells.json`](../examples/import-offset-wells.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | The file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.rows` | For a column, the values that a row may have. Put your area and block number here |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   DRILLING_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such tables.

`read_drilling_inputs` then shows the rows, as they were published.

## How to read BSEE's wells

- **`BH_TOTAL_MD` and `WELL_BORE_TVD` are feet from the rig's kelly bushing,** say BSEE's [field definitions](https://www.data.bsee.gov/Main/HtmlPage.aspx?page=borehole) for the vertical depth and the elevation. In no row is the vertical depth greater than the measured one. Your design may use another datum: never mix them.
- **Each sidetrack is a row of its own.** `WELL_NAME_SUFFIX` tells them apart. Its measured depth counts from the rig and not from where it left the first hole.
- **`*****` means that BSEE holds the depth back.** On 26 December 2026 that was so for 455 of 57,535 wells. If such a row is selected, the import stops with `value_not_reported`. The example selects four status codes that have depths.
- **The status codes are not explained** on the pages that we could read. Do not guess them.
- `WATER_DEPTH` is in the file too. The definitions do not state its unit, so the example leaves it out.
- Between spud date and total depth date lie waiting, weather and trouble. It is no drilling speed.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | The agency lists no such well. This is not proof that there is none |
| `value_not_reported` | An amount is blank, hidden or not a number |
| `column_missing`, `invalid_table`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

## Checked with real data

On 26 December 2026 the built command fetched the file live (3.5 MB) and kept 25 wells of Green Canyon block 826. A second program, written separately, kept the same 25 rows. In all 57,535 rows no well stood there twice, no vertical depth was greater than the measured one, and no total depth date came before the spud date. No drilling engineer has judged the data or its use.
