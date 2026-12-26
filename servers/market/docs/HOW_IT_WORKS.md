# How Market works

Market answers one question for one task: how does the price that the operator got compare with the market, and what would the operator's own price scenarios mean?

1. **The operator supplies three files:** a mandate, price series and price assumptions. They can add up to 13 files of [published prices](PUBLIC_DATA.md).
2. **The server compares by period.** For each required day or month it takes the benchmark and the realized price, converts gas from Mcf to MMBtu if needed, and shows the difference. A missing day stays missing.
3. **A published regional average explains, and decides nothing.** If the mandate names one, the server shows how far it is from the benchmark and how far the operator is from it. This shows whether a discount is usual in the region.
4. **Scenarios are assumptions.** The server adds the operator's benchmark assumption and differential. It never calls the sum an observed price or a forward quote.
5. **A person decides.** The employee writes an interpretation. The reviewer sees the exact files, numbers and text, and approves, rejects or asks for changes. The owner can let a [policy](AUTONOMY.md) approve routine packets.

A comparison is complete only if every required period has both prices, in the same unit, recent enough and known at the time of the analysis. Otherwise the packet names what is missing and stays blocked.

See [inputs](INPUTS.md) for the files and [the review](EMPLOYEE_WORKFLOW.md#prepare-inspect-and-decide) for the decision.
