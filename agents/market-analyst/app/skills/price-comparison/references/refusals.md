# Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `invalid_content` | A file does not have the agreed layout, or its parts do not fit together | A corrected export |
| `invalid_analysis_time`, `invalid_source_time` | A date lies in the future | A corrected export |
| `stale_source` | A file was fetched longer ago than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This file is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct a price, a date, a region or a unit. Do not suggest a value that would remove the reason.
