# Why a metric is unavailable

| Metric | Reason | Meaning |
| --- | --- | --- |
| IRR | `no_solution` | Money flows in one direction only, so no rate makes NPV zero |
| IRR | `ambiguous_series` | The cash flows change sign more than once, for example with a large cost at the end. Several rates could solve it, and none is chosen |
| IRR | `indeterminate` | Every cash flow is zero |
| IRR | `outside_solver_bounds` | The rate is below -99.9999% or above 100,000,000% per period |
| IRR | `nonconvergent` | No rate met the required precision |
| Payback | `no_initial_investment` | The first cash flow is not a payment |
| Payback | `not_recovered` | The money is not back by the last period |
| NPV, payback | `numeric_range` | The amounts are too large to calculate with. Check the money scale |

When IRR is unavailable, NPV at the declared discount rate usually still answers the question. Never offer a
rate of your own.
