# What the reasons and codes mean

## Why a price or a comparison does not count

They stand in `market.blockers`, or as the `reason` of one scenario.

| Code | Meaning | What helps |
| --- | --- | --- |
| `series_missing` | The mandate names a price series that no source has | The operator adds it |
| `commodity_mismatch` | The series is about another product | Another series |
| `price_basis_mismatch` | The series is of another kind, for example a benchmark where the operator's price belongs | The right kind of series |
| `frequency_mismatch` | Daily prices where monthly ones are asked for, or the other way round | A series with the same frequency |
| `region_mismatch` | The operator's price belongs to another region than the mandate | A price of this region |
| `unit_mismatch` | The unit cannot be compared with that of the mandate | A series in a unit that can |
| `vintage_unavailable` | The prices were published after the date of the comparison, or after they were retrieved | A corrected export |
| `future_observation` | A price for a time that had not ended yet | A corrected export |
| `observation_stale` | A price is older than the operator allows | Newer prices, or a longer limit of the operator |
| `conversion_unavailable` | Gas in Mcf without a heat content for this place and time | The heat content from the gas statement |
| `incomplete_period_coverage` | At least one period has no price on one side | The missing price |
| `numeric_unavailable` | The numbers are too large or too small to calculate with | A corrected export |
| `assumption_vintage_unavailable` | The scenarios are dated after the comparison | Scenarios of an earlier date, or a later comparison |
| `scenario_missing` | The mandate asks for a scenario that the operator did not write | The operator writes it |
| `scenario_basis_mismatch` | The scenario is for another product, region or unit | The operator corrects it |

## Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `invalid_content` | A file does not have the agreed layout, or its parts do not fit together | A corrected export |
| `invalid_analysis_time`, `invalid_source_time` | A date lies in the future | A corrected export |
| `stale_source` | A file was fetched longer ago than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This file is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct a price, a date, a region or a unit. Do not suggest a value that would remove the reason.
