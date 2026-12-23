# Import published production

`import-production` makes one private production history from the files that a regulator or an operator
publishes. You name the files, the wells and the layout. It fetches the files, checks them and keeps only
your wells. The Reservoir Engineer then uses the history like any other export.

[Public data](../../../docs/public-data.md#monthly-production) says which sources were tried, and their terms.

## Import from Colorado or the US Gulf

1. **Read the publisher's terms** and decide whether your use is allowed.
2. **Download each file once** and note its hash and its date:

   ```sh
   shasum -a 256 2024_prod_reports.zip
   curl -sI https://ecmc.state.co.us/documents/data/downloads/production/2024_prod_reports.zip | grep -i last-modified
   ```

3. **Copy [`examples/import-production.json`](../examples/import-production.json)** to a private place
   (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `layout` | The content of a file in [`examples/layouts`](../examples/layouts) |
   | `wells` | For each well your own reference, and its `key`: how the publisher names it |
   | `product` | `oil` or `gas` |
   | `connectorConfiguration.sources` | One entry for each file, with its hash and date |
   | `units` of a source | The volume column of the layout and its unit |
   | `historyFile` | Where the history is written. An existing file is never replaced |

   | Publisher | `key` |
   | --- | --- |
   | Colorado | `ApiCountyCode`, `ApiSequenceNumber`, `ApiSidetrack`, `FormationCode` |
   | US Gulf | `column_9` (API number), `column_2` (completion), `column_16` (interval) |

4. **Build and run it:**

   ```sh
   pnpm build
   CURVE_SMITH_IMPORT_FILE=/absolute/private/import.json node dist/import-production.js
   ```

5. **Copy what it prints** into `sources` of your [forecast configuration](EMPLOYEE_INPUTS.md#local-operator-exports),
   and use its ID and revision as `historySourceRef`.
6. **Say how months become rates** in the operating basis, see below.

Three Colorado years took 38 seconds and 1.2 GB of memory. A file that changed at the publisher is refused
with `revision_mismatch`: look at what changed, then register the new hash.

## From monthly volumes to rates

The history keeps the volumes and producing days as they were reported. The engineer declares in the
operating basis how they become rates. There are no defaults:

```json
"periodBasis": {
  "method": "volume-per-producing-day",
  "position": "middle-of-month",
  "minimumDaysProduced": 15,
  "maximumExcludedMonths": 6
}
```

| Month | What happens |
| --- | --- |
| Enough producing days | Rate = volume ÷ producing days, placed in the middle of the month |
| No producing days | Listed as `shut_in` |
| Fewer days than the minimum | Listed as `too_few_producing_days` |
| No report, or an empty value | Listed as `not_reported`, `days_not_reported` or `volume_not_reported` |
| Producing days, but no volume | Listed as `no_volume` |
| More listed months than the maximum | The forecast stops with `too_many_excluded_months` |

A listed month is never filled in. The list is in the forecast that the reviewer sees. Time runs on the
calendar, also while a well is shut in. Whether that suits a well is the engineer's decision.

## The same month in two files

A yearly file can hold late reports and corrections for earlier months.

- The same values count once.
- With other values, the report that the publisher accepted later counts. The earlier one stays in the
  history as `superseded`.
- Other values with the same date stop the import with `conflicting_periods`.

## Another state, province or operator

A layout is settings: the key, month, days and volume columns, their units, and how the file writes a missing
value. Add one with a small sample of the real file as a test. `grain` must be `well-completion`. A lease
total is refused, because it cannot become a well's history.

Files can come from a folder, HTTPS, S3 or SFTP. For a private data room, set
`CURVE_SMITH_CREDENTIAL_CONFIG_FILE` and an `auth` section, as in the
[connector guide](../../../connectors/README.md#read-from-a-network-location).

**Limits:** text tables, alone or zipped, up to 16 MB and 256 MB unpacked, and 64 wells in one import. A JSON
source can be at most one year old, so a history from files older than that has to be made again from a newer
release.
