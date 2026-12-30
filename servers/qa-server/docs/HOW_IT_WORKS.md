# How QA works

QA loads the approved rules, the owner's policy and the data under the current rights of the task. Then it runs every rule on every row:

| Kind of rule | It fails if |
| --- | --- |
| `completeness` | a value is missing or unknown. A zero is there |
| `correctness` | a value differs from the same well and period in another file by more than the tolerance |
| `contradiction` | the same, between the work of two specialists |
| `units` | the declared unit is another one |
| `identity` | a row belongs to another asset or well |
| `duplication` | the same key appears a second time |
| `freshness` | a row is older than allowed, has no date or lies in the future |
| `provenance` | the file is not the one that the operator approved |

**What cannot be checked is never a pass.** Two values are compared only if the well, the period and the kind of value are the same, and the other file has exactly one such row. Otherwise the row is untested. A file that cannot be read makes its rules UNTESTED, and a broken or changed one ERROR.

The result lists each defect with its place in the file as it was supplied, such as `/records/12/TD_FT`, and what was asked for. It names at most a hundred places for each rule, and counts all of them. It is kept under a reference and never changes. If the rules or a file change, it no longer counts, and the rules have to run again.

The employee then proposes what to do about a result: ask the producing owner to repair the data, decide later, or accept an exception for a limited time. The owner's policy says which of these are allowed, who can repair, for how long, and whether a critical defect can be an exception. **The result stays what it was.** An accepted FAIL is still a FAIL.

A separate enrolled data owner inspects exactly this revision, with its sources and qualification. Rights, revision and the one-time grant are checked again before the private record is kept. A restart or a repeated call returns the same receipt. Changed or withdrawn inputs need a new result and a new review.
