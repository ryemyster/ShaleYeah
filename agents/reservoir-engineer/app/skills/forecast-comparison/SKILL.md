---
name: forecast-comparison
description: Calculate and compare the declared decline forecasts of a task. Use for questions about decline, b factor, fit, held-out error, remaining volume, modeled volume or which forecast to look at.
metadata:
  version: "1.2.2"
---

# Compare the declared forecasts

## Get the evidence

1. Call `read_forecast_inputs` for the forecast IDs and their declared assumptions.
2. Call `compare_forecasts` with every forecast that the user asks about, or `calculate_forecast` for
   one of them.

Only declared forecasts exist. If the user wants another b, horizon or cutoff, say that the engineer has
to declare it in the assumptions first.

## Report for each forecast

- The name of its decline (`decline`) with its b, the fitting period, the horizon and the economic limit. The engineer
  declared b. The data did not give it.
- `stillToCome`: what the wells produce from now on by this forecast. `allWellsTogether` answers "how much is left". If
  a curve ends before the last measured rate, say that the well still produced then.
- `sinceFirstMeasurement`: the average of one well, with everything that it has already produced. Write "average per
  well". It is neither a total nor what is left.
- `errors`: both errors of each well beside `limits`, and how many observations the curve was fitted to and how many were
  held out. `check` says whether the engineer's limits are met. For an unavailable value give the reason. The
  `fit-reasons.md` reference explains each one.
- Nobody has modeled the uncertainty. Do not give a range, a percentile or a confidence.

## Compare

Start with the held-out errors, because no curve was fitted to those rates. `closestToTheHeldOutRates` names the
forecast with the lowest one, and in how many wells. A lower error on the training data alone is not a better forecast. If two
forecasts are close, say so.

`differences` holds each forecast minus the first one (`otherMinusFirst`): for what is left, and for the average per well.
A difference is no volume of a forecast. Give no other difference, and no sum, average or percentage of your own.

Do not choose the forecast for the engineer, and do not call a volume reserves, EUR or recoverable. Say
which assumptions make the forecasts differ.
