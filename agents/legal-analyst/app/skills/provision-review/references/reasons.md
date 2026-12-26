# What the reasons and codes mean

## Why a section does not apply

| Reason | Meaning |
| --- | --- |
| `wrong-jurisdiction` | It belongs to another state or authority than the matter |
| `wrong-territory` | It does not hold for this kind of land, for example Indian country |
| `wrong-activity` | It is about another activity |
| `not-yet-effective` | On the date of the matter it did not hold yet |
| `expired` | On the date of the matter it did not hold any more |
| `unknown-effective-date` | Nobody has declared since when it holds |
| `unverified-source` | The operator has not reviewed the source |

Such a section can explain what was said before, or stand in a conflict. It cannot support a requirement or an
exception.

## Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `provision_unavailable` | No such document, version or section | The IDs from `read_legal_inputs` |
| `question_unknown` | A question of the draft is not in the matter | The question IDs from `read_legal_inputs` |
| `quote_unavailable` | The words are not in the section | Read the section again and copy the words exactly |
| `ambiguous_quote` | The words appear more than once | Longer words, or `occurrence` |
| `invalid_citation` | A requirement or an exception has no quote, or the same quote twice | Add or remove a quote |
| `invalid_applicability` | A requirement or an exception quotes a section that does not apply | Quote one that applies, or write a `question` |
| `invalid_proposal` | A conflict quotes only one side | Quote both |
| `invalid_inputs`, `invalid_content` | A file does not have the agreed layout | A corrected export from the operator |
| `stale_source` | A source was fetched longer ago than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This source is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct a date, a place or a source. Do not suggest one that would make a section apply.
