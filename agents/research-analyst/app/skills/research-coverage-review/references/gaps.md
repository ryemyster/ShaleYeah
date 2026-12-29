# What the gap codes mean

`documentId` names the document. A gap with `blocking: true` stops a submission until the operator supplies a corrected source.

| Code | Meaning | Blocks |
| --- | --- | --- |
| `required_source_unavailable` | A document that a question needs was not supplied | Yes |
| `optional_source_unavailable` | A document that the plan mentions as optional was not supplied | No |
| `source_stale` | It was published longer ago than the policy allows | If a question needs it |
| `future_publication`, `future_data_date` | It is dated after the plan | If a question needs it |
| `invalid_source_date` | It was retrieved after the date of the plan, or before it was published | If a question needs it |
| `publication_date_unknown`, `data_date_unknown` | Nobody declared the date. It is not taken from anywhere else | No |
| `required_source_not_cited` | The packet has no quote from a document that a question needs | Yes. Add the quote |

A draft is refused with `quote_unavailable` if the words do not stand in the section exactly like this, with
`question_evidence_mismatch` if a question may not use that document, and with `uncited_interpretation` if an interpretation
names a document that no finding quotes. The error names the finding.
