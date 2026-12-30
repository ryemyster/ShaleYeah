# How Decision works

Decision loads the exact plan, documents and policy under the current rights of the task. Then it compares:

- **Specialists.** Each required work, its review request and its decision have to be about the same revision, task and asset, exactly as they were reviewed, by a reviewer whom the policy enrolls for that role. The limits and the dissent stay as the specialist wrote them.
- **Mandate.** Each metric against its minimum or maximum, only in the same unit, period and valuation basis.
- **Bid.** The supplied price plus the supplied costs, exactly, against funding, spend and price limits. The ceiling is the smallest amount that one of these limits leaves for the price after the other costs, and the result names that limit.
- **Portfolio.** The declared exposure of the group before and after the opportunity, as an exact fraction and rounded in percent, against the limit of the mandate.

One exception anywhere, and the assessment is `defer`. Missing inputs, other revisions and open conflicts stay as exceptions.

The employee answers each question with exact quotes from the documents that it requires. Decision finds each quote and computes its position and hash. The quote is the whole observation. Only the summary is in the employee's own words, and it is marked `unverified`. [Published lease bids](PUBLIC_DATA.md) stand beside the documents and change nothing.

A separate enrolled investment owner inspects exactly this revision, with its sources and qualification. Rights, revision and the one-time grant are checked again before the private record is kept. A restart or a repeated call returns the same receipt. Changed or withdrawn inputs need new work and a new review.
