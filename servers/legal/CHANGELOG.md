# Changelog — @shaleyeah/server-legal

## [Unreleased]

- #1181, breaking: the tools for reading return names and words (`src/shown-legal.ts`). In rehearsals one answer in six made up a clause, because `read_legal_inputs` listed only the names and lengths of the sections. The draft, and so the memo for the review, still holds every value as it was declared.
  - `read_legal_inputs` has the words of each section up to 600 characters, and 12,000 in all. Whether a section applies is there in words with its dates. The dates were in no result, so a model took the revision of a law for the day since when it holds.
  - A declared conflict stands with its question: it is unknown which section applies, also if one is newer.
  - A document that a question needs and nobody supplied is named there.
  - `compare_legal_sources` has the words of the sections. Without a selection it takes those in a declared conflict.
  - `reviewStatus` and `legalClearance` are only in the draft. In a result for reading, a model took them for the state of a review.
  - A wrong name is refused with `wrong_document_name` or `wrong_question_name` and the names that exist, in place of `provision_unavailable` and `question_unknown`. New refusals: `section_does_not_apply`, `conflict_needs_both_sides`, and `memo_not_complete`, which names what the employee left out. Before, such a memo became blocked work, and a model told the person that the operator has to supply it.
  - The revision of a document and the title of a memo may be left out.

- #1197: the review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`. No setting changes.
  - The packaging and container checks are shared scripts of the repository. `test:extraction`, which ran the same check again, is gone.

- #1121: the documents and `.env.example` name the import settings, files of regulations and policies.

- #1084: a result lists its sources once, in `sourceArtifacts`. The second copy of the main one, `sourceArtifact`, is left only where one source was read. Schemas that nothing else used are no longer exported, and `test:coverage`, which only called `test`, is gone.

- #902: an owner's policy may approve `record_legal_memo`, through the optional `review.autonomy` of the private binding. Without it, a person approves everything. A memo that asks the reviewer something is never covered. [How to set it up](docs/AUTONOMY.md).

- #899: a review may name the employee's own remembered findings; those of another employee are refused. `examples/review.mjs` is the SDK's shared review command, with `outcomes` and plain-text reasons.

- #898: a memo can be submitted from any question of a conversation, also after a skill was loaded. Before, the review refused such a context. `read_legal_provision` returns only the file that holds the section, in `sourceArtifact`; before, that was always the main document file, also for a regulation from a file of its own, and `sourceArtifacts` listed all of them.

- #896, breaking: `draft_legal_memo` takes a `title` and `issues` with quoted words instead of a complete proposal. The server finds each quote, and a refusal says which one is wrong. `prepare_legal_review` is now `prepare_review` and `legal_review_status` is `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` instead of failing.

- #895: add `import-regulations`, which fetches sections of the Code of Federal Regulations live from the official edition, with the dates on which their text changed. Further files of documents can be supplied next to the corpus, each with its own hash.

- #894, breaking: read every source through the shared connector runtime. The private binding is version 0.2.0: `connectorConfiguration` replaces `sources` and `sourceGrant`. [How to name the files](docs/INPUTS.md#name-the-three-files). Delete the snapshot hook `createLegalSnapshotHook`, which no launcher used.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #788: report safe native child phases, elapsed/deadline, exit/termination and
  actual source/model/token-count request totals. Preserve the existing native
  and qualification deadlines, successful outputs and all protected review
  assertions; remove raw child output/arguments from failure summaries.

- #683: replace source-less default analysis with ten current source/provision/citation,
  memo and review tools. Validate exact JSON exports, UTF-8 quote identity, provision-level
  scope/date eligibility, required questions/revisions and retained conflicts. Bind
  current file bytes/rights, private audit/redaction, installed qualification and separate
  enrolled human review before private recording. Add generic MCP and independent
  source/archive/container controls; delete default risk/cost/timeline and keyword
  derivations, silent LLM fallbacks and old tests. No model key, legal clearance,
  signature, filing, waiver, settlement or capital authority is supplied by this backend.

## [0.2.0] — 2026-06-10

### Added
- Split `src/index.ts` into focused domain modules: `src/tools/regulatory.ts`, `src/tools/contract.ts`, `src/tools/compliance.ts` (#370)
- Added third MCP tool: `assess_compliance` backed by `compliance.ts`
- `servers/legal/tests/tools.test.ts` — 32 unit tests for domain logic (no API key required)
- Backward-compat exports preserved so existing tests continue to pass

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/legal.ts`
