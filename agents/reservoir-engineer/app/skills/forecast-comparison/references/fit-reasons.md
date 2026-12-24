# Why a fit is unavailable or a validation failed

| Result | Meaning | What can help |
| --- | --- | --- |
| `insufficient_history` | Fewer than three observations in the fitting period | More history, or another fitting period |
| `nonpositive_history_rate` | A rate in the fitting period is zero or less | Check the history |
| `numeric_range` | The declared b does not give a usable curve for these rates. With b above 0 this also happens for real shale wells, because of how the fit is calculated ([#1068](https://github.com/ryemyster/ShaleYeah/issues/1068)) | Tell the engineer. It does not prove that b is wrong |
| `outside_decline_model` | The rates do not decline over the fitting period | Another fitting period |
| `no_holdout_history` | Nothing was held out | An earlier end of the fitting period, or more history |
| Validation `failed` | A count or an error misses a threshold that the engineer declared | Name the threshold and the value |

A failed validation blocks the work for review. Do not suggest another threshold to make it pass.
