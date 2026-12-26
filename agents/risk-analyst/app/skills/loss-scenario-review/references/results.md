# What the results mean

## Limits and gaps in `coverage`

| Blocker of the work | Field | Meaning |
| --- | --- | --- |
| `missing-category` | `missingCategories` | The policy requires a category that no risk has |
| `unsupported-evidence` | `unsupportedRiskIds` | A risk has no supporting evidence |
| `conflicting-evidence` | `conflictingRiskIds` | The evidence of a risk disagrees |
| `unknown-severity` | `unknownSeverityRiskIds` | Nobody has declared how severe a risk is |
| `unmitigated-severe-risk-limit` | `unmitigatedSevereRiskIds` | More severe risks without a verified mitigation than the policy allows |
| `expected-loss-limit` | `expectedLossWithinLimit` | The expected loss is above `maxExpectedLoss` |
| `tail-probability-limit` | `tailProbabilityWithinLimit` | A loss at or above the threshold is more probable than `maxTailProbability` |

One severe risk without a verified mitigation is listed even if the policy allows one. It is a blocker only above the
allowed number. A severe risk is listed even if its declared weight is zero.

## Values that are not there

| Value | Reason | Meaning |
| --- | --- | --- |
| correlation | `zero_variance` | One of the risks occurs in every declared state, or in none. There is nothing to compare. It is not a correlation of zero |

## What the method cannot say

- It lists complete declared states. A real year can bring something that no state describes.
- It does not simulate random years, and it has no net present value, rate of return or confidence.
