# What a blocker of the work means

`draft_risk` and `prepare_risk_review` name these. The result of `compare_risk_scenarios` says the same in words, under `limits`.

| Blocker | Meaning |
| --- | --- |
| `missing-category` | The policy requires a category that no risk has |
| `unsupported-evidence` | A risk has no supporting evidence |
| `conflicting-evidence` | The evidence of a risk disagrees |
| `unknown-severity` | Nobody has declared how severe a risk is |
| `unmitigated-severe-risk-limit` | More severe risks without a verified mitigation than the policy allows |
| `expected-loss-limit` | The expected loss is above the limit of the policy |
| `tail-probability-limit` | A large loss is more probable than the policy allows |

A severe risk counts even if its declared weight is zero.

## What the method cannot say

- It lists complete declared outcomes. A real year can bring something that no outcome describes.
- It does not simulate random years, and it has no net present value, rate of return or confidence.
