# Source inputs

The operator supplies a task assignment and exact SourceArtifacts for three JSON files. Each artifact binds customer, asset, task and employee scope, task revision, whole-file SHA-256, retrieval/as-of dates and usage policy. These hashes are separate from the hashes of decoded source sections used by citations.

The plan declares version/id/revision, market or competition purpose, topic/region/timeframe/asOf, subjects, questions with required document IDs, optional document IDs and known unresolved disagreements. The corpus contains documents with version/id/revision, publisher, source class/URI, original publication/data-as-of/retrieval dates and named text sections. The policy declares maximum publication age, visible unknown dates, exact-section deduplication, unverified interpretation and private recording only. See exported Zod schemas and the package-local synthetic fixture for a concrete executable example.

`draft_research_packet` accepts `{version,summary,findings,interpretation}`. A finding supplies id, questionId, optional subject, a statement identical to its quote and the citation returned by `cite_research_evidence`. Interpretation is null or `{status:"unverified",text,documentIds}`. Source count, authority fields and invented facts cannot be supplied. Quote offsets count UTF-8 bytes in the exact decoded section; read-page offsets count Unicode code points. No fuzzy text or duplicate normalization is claimed.

Local bindings require explicit owner UID/subject enrollment, source grants/operations/expiry, private storage and event output. The binding is reread and file bytes rehashed before delivery. Changes, revocation, expiry, secret-bearing content, wrong hashes/scope or missing export rights block use.

The proposed summary carries `summaryStatus: "unverified"`; it is not a source-reported fact. A research as-of cut cannot be later than the current trusted clock.
