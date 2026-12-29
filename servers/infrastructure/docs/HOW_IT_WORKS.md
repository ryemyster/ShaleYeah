# How Infrastructure compares supplied options

Infrastructure loads the exact plan, documents and policy under the current rights of the task. Then it compares, for each option:

- **Capacity.** Available capacity less peak demand, exactly, for each stream and unit. Rated capacity is shown and never used in its place. Another stream or unit is an exception, and nothing is converted.
- **Map layers.** Whether a layer has the coordinate system of the site, and whether its extent, as declared, includes it. No route is drawn and nothing is surveyed.
- **Quoted cost.** Each line is quantity times rate, rounded to cents, half up. The lines are added and compared with the budget.
- **Requirements and conflicts,** with the state that the source reports.

The employee reads an exact value as a decimal, such as `1500`. The packet for the reviewer keeps the fraction, `1500/1`.

Missing inputs, other revisions and open conflicts stay as exceptions.

The employee answers each question with exact quotes from the documents that it requires. Infrastructure finds each quote and computes its position and hash. The quote is the whole observation. Only the summary is in the employee's own words, and it is marked `unverified`. [Published pipelines](PUBLIC_DATA.md) stand beside the documents and change nothing.

A separate enrolled planning owner inspects exactly this revision, with its sources and qualification. Rights, revision and the one-time grant are checked again before the private record is kept. A restart or a repeated call returns the same receipt. Changed or withdrawn inputs need new work and a new review.
