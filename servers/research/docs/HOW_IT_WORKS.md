# How Research works

Research loads the exact plan, documents and policy under the current rights of the task. Published documents come in files of their own, and are read like the supplied ones. Then it checks:

- **Coverage.** For each question, whether every required document is there and how old it was on the date of the plan.
- **Dates.** Publication, data and retrieval dates stay apart. A document that is too old, dated after the plan or retrieved before it was published is a gap. An unknown date is shown as unknown.
- **Repeated sections** with exactly the same words. They are listed, and count as one report.
- **Disagreements** that the operator declared. Nobody here compares what documents say, so `sourcesAgree` is always `unknown`.

A gap in a required document blocks the packet. Other gaps stay visible.

The employee answers each question with exact quotes from the documents that it requires. Research finds each quote and computes its position and the hash of its section. The quote is the whole finding. The summary and an optional interpretation are in the employee's own words. Both are marked `unverified`, and an interpretation names the quoted documents that it rests on.

A separate enrolled research owner inspects exactly this revision, with its sources and qualification. Rights, revision and the one-time grant are checked again before the private record is kept. A restart or a repeated call returns the same receipt. Changed or withdrawn inputs need new work and a new review.
