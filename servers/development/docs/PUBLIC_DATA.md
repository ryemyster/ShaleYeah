# Import published permit dates

`import-public-data` fetches a table of permit records that an agency publishes, checks it and writes one private table. An asset owner can then compare the supplied permit window with how long decisions really took. The ready example reads the submittals of one offshore plan from the Bureau of Safety and Environmental Enforcement (BSEE).

**A published record is about another project.** It changes no duration, no permit window and no date of your plan, and it does not make your permit ready. If it changes your mind, the operator changes the plan.

[Public data](../../../docs/public-data.md#offshore-wells-plans-and-pipelines) lists the sources that were tried, and their terms.

## Import a table

1. **Read the publisher's terms** and decide whether your use is allowed. BSEE's [disclaimer](https://www.bsee.gov/site-page/disclaimer) says that its information is public and may be copied, asks to be named, and gives no warranty.
2. **Fetch the file once** and note its hash. BSEE writes it again often, so do the next steps on the same day:

   ```sh
   curl -s https://www.data.bsee.gov/Plans/Files/PlansRawData.zip | shasum -a 256
   ```

3. **Copy the example** [`import-plan-approvals.json`](../examples/import-plan-approvals.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | The file, with its hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The table's evidence ID, and where it is written. An existing file is never replaced |
   | `selection.table` | The name of the table in the archive, without its ending. BSEE's file holds five different ones |
   | `selection.rows` | For a column, the values that a row may have. Put the plan numbers here, up to 64 |
   | `selection.columns`, `selection.units` | What to keep, and the units of the amounts. The source declares the same ones |

4. **Build and run it:**

   ```sh
   pnpm build
   DEVELOPMENT_IMPORT_FILE=/absolute/private/import.json node dist/import-public-data.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding, and add `csv` to the formats of its connector. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such tables.

`read_development_inputs` then shows the rows, as they were published.

## How to read BSEE's submittals

- **One plan has several rows,** one for each submittal. `PLAN_SUB_CODE` tells them apart.
- **`PLAN_SUB_RECV_DT`** is the day of receipt, **`DEEMED_SUBMITTED_DATE`** the day from which it counted as complete, and **`PLAN_FNL_ACTN_DT`** the day of the final action. Choose the interval that you need before you look at the numbers.
- **Blank is unknown.** On 26 December 2026, 9,841 of 34,665 rows had no date of completeness, and 1,000 no date of the final action. Plan N-10181, the example, has a row whose final action has a code but no date.
- **Some dates contradict each other.** In 26 rows the final action came before the receipt. Do not use such a row.
- **The codes are not explained** on the pages that we could read. Do not guess them.
- These are plans for federal offshore leases. Onshore permits have other agencies and other times.

## What stops an import

Nothing is filled in, and no table is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No answer from the publisher |
| `no_rows` | The agency lists no such plan. This is not proof that there is none |
| `value_not_reported` | An amount is blank, hidden or not a number |
| `column_missing`, `invalid_table`, `too_many_rows` | The table is not what the selection asks for, or more than 5,000 rows match |
| `unit_mismatch` | The source does not declare the units of the selection |

## Checked with real data

On 26 December 2026 the built command fetched the file live (5.8 MB) and kept the four submittals of plan N-10181. A second program, written separately, kept the same four rows. No planner has judged the data or its use.
