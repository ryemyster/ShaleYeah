# Legal input contract

The version 0.1.0 source payloads are exact JSON exports. A separate connector configuration binds each file's SHA-256, source identity/revision, customer/asset/task/employee scope, usage policy and read rights. Native PDF parsing and paid vendor mappings need separate qualification.

## Three source payloads

1. **Matter:** `version`, exact `matterRef`, `jurisdictionId`, `territoryId`, `activityId`, ISO `asOfDate`, and requested `questions` with exact `questionRef`/`prompt`.
2. **Corpus:** `version` and `documents`. Each document has exact `documentRef`, `title`, `sourceKind` (`contract`, `primary-law`, `guidance`, `counsel-note`), `sourceUri` and `sections`. Each section supplies `sectionId`, actual `text`, explicit jurisdiction/territory/activity ID arrays, `effectiveFrom`, nullable `effectiveUntilExclusive` and `sourceStatus` (`operator-reviewed` or `unverified`). Provision-level metadata allows an exception within the same document to have a different scope.
3. **Checklist:** `version`, exact `policyRef`, the same requested question references, their `requiredDocumentRefs`, and declared `conflicts`. Each conflict has exact `conflictRef`, `questionRef` and two or more distinct provision references. A checklist describes coverage rather than a prefilled answer or executable legal rule.

IDs and revisions are exact canonical identifiers; two revisions of one document remain distinct. Date intervals are inclusive at the start and exclusive at the end. Unknown/unverified/out-of-scope provisions cannot justify affirmative requirements. There is no inferred jurisdiction hierarchy or legal-truth oracle. Full strict schemas live in `src/legal-memo.ts`; independently authored examples and source provenance live in `tests/fixtures/source-oracles.json`.

## Proposal and result

The employee gives `draft_legal_memo` its `issues`, and a `title` if it wants one. Without it, Legal names the matter. Each issue has a `questionId`, a `kind` (`requirement`, `exception`, `question`, `conflict`), a `statement` and `citations`: a document, a section and the quoted words. Legal finds the words, computes their UTF-8 span and SHA-256, and gives each issue its identity. The revision of a document may be left out if only one was supplied. A refused tool returns `success: false` with a `blocker`.

| A memo is refused with | When |
| --- | --- |
| `wrong_question_name`, `wrong_document_name` | A name does not exist. The refusal lists those that do |
| `quote_unavailable`, `ambiguous_quote` | The words are not in the section, or more than once. The refusal names the issue and the citation, and never holds the text of a source |
| `section_does_not_apply` | A requirement or an exception quotes a section that does not apply |
| `conflict_needs_both_sides` | A conflict quotes only one section |
| `memo_not_complete` | A question, a required quote or a declared conflict is missing, although its document was supplied. The refusal names each one |

A document that the operator did not supply is no mistake of the employee: the work is blocked, and names it.

The backend derives canonical `work` and `legal`, including all applicability reasons, missing required questions/documents/eligible anchors and missing declared conflicts. Readiness means complete source-backed proposed work for review. It does not establish legal entailment, professional acceptance or clearance.

## What the tools show

The tools for reading return names and words. The draft holds every value as the operator declared it, and only the draft is reviewed.

| Value | How it is shown |
| --- | --- |
| Questions | What each one asks, which documents it needs, whether one of them was not supplied, and a declared conflict with both of its sections |
| Sections | The words of a section up to 600 characters, and 12,000 for all of them, first those of the documents that a question needs. A longer one is read with `read_legal_provision` |
| Whether a section applies | "Yes, since 2019-01-01", or "No" with each reason and its dates. It is the operator's statement |
| A conflict | That it is unknown which side applies, also if one is newer |
| Versions | The revision as a name. A revision such as `2025` is no date since when something holds |

## Local private binding

`LEGAL_CONFIG_FILE` names a version 0.2.0 binding with `sourceAuthority: "operator-attested-export"`, `qualification`, private `directory`/`auditFile`, event `correlation`, a closed task-assignment contract, `matterSourceRef`/`corpusSourceRef`/`policySourceRef`, and `connectorConfiguration` with the [three files](#name-the-three-files). Task inputs and all exact source references must agree.

`sourceOperations` says what a source may be used for: `read` lets the employee look at it, `export` lets it use the source in a memo and a review. The binding also has `localOperator` (`uid`, `subjectId`), `sensitiveFiles` and `maxSourceAgeSeconds`. Paths are absolute. Files are owner-only and symlinks are denied. The state directory and audit path are private; the audit file belongs directly inside that directory. A file that no longer has its declared hash is refused at its next read.

## Name the three files

Every file is read through the [shared connector runtime](../../../connectors/README.md). It checks the current grant, the hash, the age and the format, and records each read or refusal in the audit file. Nothing replaces a file that it refuses.

`connectorConfiguration` in the private binding is the [standard connector configuration](../../../connectors/README.md#configuration-versions) 0.2.0, with the three `json` sources in one private folder:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "corpus.json",
    "format": "json",
    "units": [],
    "evidence": { "id": "evidence.corpus", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The grant in the same configuration says who may read which source, and until when. The grant, the three source references and the review policy may change while the server runs, and count at once. Any other change stops it until it is started again.

Documents may come in more than one file. Up to 13 further `json` sources in the form of the corpus are joined with it, each with its own hash and date, for example [federal regulations](PUBLIC_DATA.md). Every document may appear only once.

## Review

Optional `review` supplies the closed review `policy`, separately enrolled `localReviewer` (`uid`, `subjectId`) and an optional installed `qualificationConfigFile`. It can also hold [approval policies](AUTONOMY.md), which are off by default. The policy binds the task/requester, reviewer IDs, `record_legal_memo`, `private-legal-memos`, expiry, grant lifetime, bounds, usage/context/retention policies and mandatory `no-blockers`, `evidence-present`, `eval-present` gates. Employee scopes are `legal:review`/`legal:record`; source work also needs `legal:read`/`source:read`. Human review needs `legal:human-review` and independent enrollment. See `src/configuration.ts` and [integration](INTEGRATION.md).
