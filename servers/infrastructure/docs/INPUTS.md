# Supply Infrastructure inputs

Supply three UTF-8 JSON exports through current operator-file contracts or an authorized normalized snapshot hook. The versioned schemas are in the backend's `infrastructure-packet` module.

| Export | Content |
| --- | --- |
| Plan | Exact project/plan revisions, as-of date, declared CRS and extent, peak demand by stream/unit, required evidence, alternative capacity/layer/quote/requirement references and questions |
| Corpus | Attributed original sections and dates; explicitly available versus rated capacities; declared layer CRS, extent, vintage and coverage; quote quantity/rate/unit/currency/validity; source-reported requirement states and conflicts |
| Policy | Exact project/plan scope, required demands/layer kinds/quotes/requirements, source age, currency, budget, half-up per-line cent rounding and private destination |

Dates use `YYYY-MM-DD`; nonnegative decimal inputs are bounded strings with up to six decimal places. Missing values remain null. Oil and water remain distinct even when both use bbl/d. Rated capacity does not supply available service. The backend performs no unit or CRS conversion and no hydraulic, equipment-sizing or surveyed routing calculation.

A declared rectangle containing the requested extent establishes supplied planning coverage only. Missing gathering, water, rights or permit layers remain exceptions. Original source dates are separate from retrieval time. Quote totals cover supplied scope only; unlisted work is not a complete project estimate. A known permit block remains an attributed block in advisory work; unknown required evidence prevents qualification.

Operator files and normalized offline API snapshots are supported. GIS, spreadsheet, commercial or proprietary exports need an explicit authorized normalization step into this contract. Paid vendors and live API entitlements have not been verified.
