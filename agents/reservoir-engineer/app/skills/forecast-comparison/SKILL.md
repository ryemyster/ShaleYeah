---
name: forecast-comparison
description: Calculate and compare the declared decline forecasts of a task. Use for questions about decline, b factor, fit, held-out error, remaining volume, modeled volume or which forecast to look at.
metadata:
  version: "1.1.0"
---

# Compare the declared forecasts

## Get the evidence

1. Call `read_forecast_inputs` for the forecast IDs and their declared assumptions.
2. Call `compare_forecasts` with every forecast that the user asks about, or `calculate_forecast` for
   one of them.

Only declared forecasts exist. If the user wants another b, horizon or cutoff, say that the engineer has
to declare it in the assumptions first.

## Report for each forecast and well

- The declared b and its name: 0 is exponential, 1 is harmonic, anything else is hyperbolic. The fitting period, the horizon and the economic limit.
- How many observations trained the model, how many were held out, and both errors. Name the threshold
  that each one is compared with.
- `status`, exactly as returned. If a fit is unavailable, give its reason. The `fit-reasons.md` reference
  explains each one.
- Modeled volume, remaining volume and observed production as three separate things. The modeled volume
  of several wells is the average per well. Write "average per well", never "total".
- No difference, sum or percentage of your own. Give the values as returned.
- That uncertainty is unavailable. Do not give a range, a percentile or a confidence.

## Compare

Compare held-out errors first, because the model did not see those observations. A lower error on the
training data alone is not a better forecast. If two forecasts are close, say so.

Do not choose the forecast for the engineer, and do not call a volume reserves, EUR or recoverable. Say
which assumptions make the forecasts differ.
