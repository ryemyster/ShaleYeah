# What the codes mean

## Exceptions of the examination

| Code | Meaning |
| --- | --- |
| `missing_instrument` | A required document was not supplied, or does not count because of another exception |
| `missing_predecessor` | The document builds on an earlier one that is not there or does not count |
| `duplicate_instrument`, `duplicate_recording` | The same document or recording was supplied twice |
| `ambiguous_instrument_order` | Two documents have the same place in the order |
| `wrong_tract` | The document is about another tract or jurisdiction |
| `future_instrument` | It took effect or was recorded after the date of the examination |
| `unverified_instrument` | The operator has not confirmed the document |
| `declared_conflict` | The operator says that documents disagree. The reviewer decides |
| `incomplete_opening`, `overallocated_opening` | The opening shares are less or more than the whole. The rest has an unknown holder |
| `conflicting_opening`, `duplicate_opening_position`, `ambiguous_opening` | The opening shares contradict each other, or are not at the start of the chain |
| `unknown_party` | A name that is not in the list of parties |
| `self_transfer`, `duplicate_transfer` | Seller and buyer are the same, or a transfer appears twice |
| `missing_grantor_interest`, `over_conveyance` | Someone conveys what they did not hold, or more than they held |
| `unknown_share_basis`, `unknown_burden_basis` | It does not say what the share is a share of |
| `ambiguous_depth_bands`, `depth_unit`, `wrong_depth`, `partial_depth_scope` | The depths overlap, have another unit, or do not fit the bands |
| `unknown_burden_coverage`, `missing_burden`, `omitted_burden`, `duplicate_burden` | The list of burdens is not complete, or not clear |
| `missing_working_interest`, `over_burdened`, `nri_scope` | No net revenue interest can be calculated for this holder and band |
| `missing_lease`, `duplicate_lease` | A required lease is not there, or is there twice |
| `unknown_lease_holding`, `lease_holding_not_satisfied` | The primary term has ended, and holding is unknown or reported as missing |
| `missing_question_coverage` | The draft has no quoted answer to a question |
| `missing_instrument_citation` | The draft quotes nothing from a required instrument |

## Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `instrument_unavailable` | No such instrument, version or section | The IDs from `read_title_inputs` |
| `quote_unavailable` | The words are not in the section | Read the section again and copy the words exactly |
| `ambiguous_quote` | The words appear more than once | Longer words, or `occurrence` |
| `invalid_proposal` | A question of the draft is not in the examination | The question IDs from `read_title_inputs` |
| `invalid_inputs`, `missing_source_section`, `invalid_content` | A file does not have the agreed layout | A corrected export from the operator |
| `stale_source` | A source is older than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This source is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct an exception. Do not suggest a share or a date that would make one go away.
