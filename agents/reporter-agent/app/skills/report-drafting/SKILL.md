---
name: report-drafting
description: Write or change a private report from reviewed work. Use when the user wants a report, a summary, a one-page overview, highlights, a shorter or a friendlier version, or a text for a certain audience.
metadata:
  version: "1.0.1"
---

# Draft a report

1. Call `read_report_inputs`. The audience, the purpose and the disclosures are the owner's, and you cannot change them.
2. Call `check_report_sources`, and `read_reviewed_work` for each source.
3. Write the two parts that are yours:
   - `highlights`: the findings that matter most for the purpose, with their `sourceId` and `id`. Include what speaks against
     it, and what is unknown. The server writes their values.
   - `summary`: a few sentences for the audience. Name what is assumed and what is open. A number may stand in it only exactly
     as a source or the report states it. Without a number is better than with a changed one.
4. Call `draft_report`. The server adds every value, assumption, open point and disclosure, and leaves none out.

## If it is refused

| Code | What to do |
| --- | --- |
| `unsupported_number` | The message names the number, and the nearest value if a source has one. Write it exactly like that, or take it out |
| `unknown_highlight`, `source_not_supplied` | The message names the findings or the sources that there are |
| `not_shared` | The reviewer shared this work with somebody else. Only they can share it again |
| `missing_sources`, `invalid_requirements` | The operator has to supply reviewed work, or correct the requirements |

## Never

- Do not leave out a weak point, a conflict or a disclosure to make the report shorter or friendlier. Shorten your summary.
- Do not recommend, rank or decide. Do not call a value good, bad, safe or certain.
- Do not call the draft published, approved or final.

Show the user your summary and the open points, and say that the rest of the report repeats the sources word for word.
