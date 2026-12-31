# Financial inputs and human review

The Economist prepares an advisory scenario from the operator's financial
evidence. Econobot calculates the supplied net cash flows. A net cash flow is
money received after the operator has accounted for costs, ownership and fiscal
terms. The calculator does not invent those inputs or construct a tax model.

The operator supplies a private JSON binding through `ECONOBOT_CONFIG_FILE`.
It selects a task, the source files, scenario definitions, source rights, an
enrolled human reviewer, and private locations for state and audit events.
File paths and credentials belong to this host configuration, not model arguments.

Each scenario declares currency, effective discount rate per period, period
unit, nominal or real money basis, start date, working interest and revenue
interest. A scale of `1` means amounts are already expressed in the declared
currency units. Convert an export reported in thousands or millions explicitly
before using it; the service does not guess a scale.

Its assumption, forecast, price-deck, cost, ownership and tax/royalty references
must identify actual authorized task inputs by their exact revisions. A missing
or stale reference blocks the work. These references do not certify that a
forecast or fiscal assumption is professionally correct. The human reviewer
sees the source text and the declared basis before accepting a private scenario.

The primary cash-flow CSV uses these columns:

```csv
scenarioId,scenarioRevision,period,netCashFlow
base,r1,0,-100
base,r1,1,110
```

Period zero is the initial date. Later rows are consecutive, equally spaced
period ends. Negative values are payments and positive values are receipts.
Zero is a real value. Missing, nonnumeric or irregular rows are rejected.
The example uses synthetic amounts and is not a forecast or investment recommendation.

The ownership source uses fractions, with one row for each selected scenario:

```csv
scenarioId,workingInterest,revenueInterest
base,0.5,0.4
```

Working interest describes the operator's declared share of costs; revenue
interest describes its declared share of revenue. The service checks that these
values match the scenario definition. It preserves the remaining source exports
for review and does not recreate proprietary fiscal models.

The price deck may have any columns. With these five, the tools show the price beside its scenario:

```csv
scenarioId,period,price,currency,unit
base,1,68,USD,bbl
```

No calculation uses that price. The net cash flows already hold it. A deck with other columns, or with a period that is
missing or there twice, blocks nothing. The tools then name the file to read.

## What the tools show

`read_scenario_inputs`, `calculate_scenario` and `compare_scenarios` return values for reading:

| Value | How it is shown |
| --- | --- |
| NPV | The rounded amount with its currency, and whether more or less comes back than is paid at the declared discount rate |
| IRR | In percent, with its period. If there is none, the reason in words |
| Payback | The period in which the money is back without discounting, and whether it is back by the last period with discounting |
| Price | The declared price with its unit, and its first, last, lowest and highest value if it changes |
| Comparison | The order by NPV, and how far each scenario is from the others. In percent of the other NPV too, if that one is above zero. With more than four scenarios, each is compared with the best one only |
| Published prices | The latest price of each series and its range, if the task has an [imported table](PUBLIC_DATA.md) of them |
| Sources | What each file is used for |

`compare_scenarios` without `scenarioIds` takes every declared scenario. A name that nobody declared is refused
with `wrong_scenario_name` and the declared ones. The draft holds every value as it was calculated, and only the
draft is reviewed.

## Work and review

The agent can read source identities first, request a bounded page of source
text, calculate or compare scenarios, and prepare exact work for review. These
calls do not authorize capital spending. The enrolled human uses the separate
review interface:

```sh
node examples/review.mjs inspect REVIEW_ID NEW_PRIVATE_PACKET_FILE
node examples/review.mjs decide REVIEW_ID PACKET_DIGEST request_changes PRIVATE_REASON_JSON
```

The reason file is an owner-only JSON file containing a `reason` string.
`approve` and `reject` are also supported decisions. Approval requires a trusted
installed qualification guard; a candidate's own claim of passing evaluations
is insufficient. After approval, the employee can record the exact private
scenario once. Changed sources, assumptions, rights or revisions require fresh
review. No binding offer, capital commitment or external publication is exposed.
By default a person approves every scenario. An owner can let an
[approval policy](AUTONOMY.md) approve routine ones.

Operator CSV and licensed exports use the installed file connector. Public and
internal systems can supply the same source contract through installed adapters.
To compare a scenario with published prices or federal royalties, [import published
data](PUBLIC_DATA.md) and add the table to the inputs of the task.

PHDwin's [economic calculation guide](https://www.phdwin.com/wp-content/uploads/2017/03/Economics-Basics.pdf)
and [report guide](https://support.phdwin.com/documentation/running-reports/)
explain why net financial basis, ownership, currency, units and report scale
must remain visible. These references guide the input boundary; they do not
establish compatibility with a proprietary database or certify petroleum economics.
