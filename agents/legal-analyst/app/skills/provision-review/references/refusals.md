# Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `wrong_document_name` | No such document, version or section. Nothing is missing | A name from the refusal or from `read_legal_inputs` |
| `wrong_question_name` | The matter has no such question | A name from the refusal |
| `quote_unavailable` | The words are not in the section | Copy the words exactly from `read_legal_inputs` |
| `ambiguous_quote` | The words appear more than once | Longer words, or `occurrence` |
| `section_does_not_apply` | A requirement or an exception quotes a section that does not apply | Quote one that applies, or write a `question` |
| `conflict_needs_both_sides` | A conflict quotes only one section | An entry for the other side too |
| `memo_not_complete` | A question, a quote or a conflict is missing, and its document is there | Write what the refusal names |
| `invalid_citation` | The same words are quoted twice | Remove one |
| `invalid_inputs`, `invalid_content` | A file does not have the agreed layout | A corrected export from the operator |
| `stale_source` | A source was fetched longer ago than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This source is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct a date, a place or a source. Do not suggest one that would make a section apply.
