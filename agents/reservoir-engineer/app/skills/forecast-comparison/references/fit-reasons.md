# Why a fit is unavailable or a validation failed

| Result | Meaning | What can help |
| --- | --- | --- |
| `insufficient_history` | Fewer than three observations in the fitting period | More history, or another fitting period |
| `nonpositive_history_rate` | A rate in the fitting period is zero or less | Check the history |
| `rates_do_not_decline` | A flat line is closer to the rates of the fitting period than any decline | Check for a shut-in, a workover or choke changes. Perhaps another fitting period |
| `decline_too_steep` | The rates fall faster than the model allows | Check the units and the first months |
| `numeric_range` | The rates or volumes are too large or too small to calculate with | Check the units |
| `no_holdout_history` | Nothing was held out | An earlier end of the fitting period, or more history |
| Validation `failed` | A count or an error misses a threshold that the engineer declared | Name the threshold and the value |

A failed validation blocks the work for review. Do not suggest another threshold to make it pass.
