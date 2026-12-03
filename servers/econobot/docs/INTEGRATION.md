# Integration contract

Use the pinned MCP 2026-07-28 profile and the full request in the
[README](../README.md). Tool names stay calculate_dcf, analyze_economics and
sensitivity_analysis; their input/output shapes now require explicit periodic
cash-flow data.

calculate_dcf returns metric objects, not bare numeric IRR/payback scalars.
The IRR is a decimal per declared period; payback counts period ends.
Every unavailable metric has null value and a reason. A successful MCP response
means the calculation executed, not that every metric exists or a human
approved the investment.

analyze_economics accepts a complete input contract and optionally requests
separate unreviewed interpretation. sensitivity_analysis accepts explicit
scenario contracts in the same period/currency, with unique scenario IDs.
Legacy filePath/dataType, inferred prices/costs/production, arbitrary outputPath
and variance-generated scenarios are rejected. The tools do not read or write
caller-selected files.

The [Economist employee](../../../agents/economist/README.md) uses ADK/Python
with the installed model/context/evaluation/review components. Its source-backed
scenario workflow and exact enrolled human review are implemented independently
of these caller-input calculators. References identify supplied revisions;
they do not replace current source rights or actual human approval.

For HTTP, the embedding host supplies identity, scopes and audit using the
[SDK access contract](../../../sdk/docs/http-access.md). The stock role launcher
classifies its employee scenario tools. The three caller-input utilities remain
available through generic stdio; serving them over HTTP requires an explicitly
configured host policy. The [technical qualification matrix](../../../docs/mvp/technical-qualification.md)
records catalog visibility, stock-policy denials, installed/native execution and
the limits of fixture evidence.
