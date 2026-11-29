# How Research Works

A caller supplies a question, a scope and permitted source URLs. The server collects bounded text snapshots, asks the model to select exact quotations, and checks those quotations against the captured text before returning them.

## Evidence checks

A finding identifies one source URL and a unique quote. The server derives the normalized-text SHA-256 and the quote's UTF-8 start and exclusive end byte offsets. These locations refer to collected plain text after HTML normalization, rather than original HTML markup.

Source dates travel with the report. The built-in reader records retrieval time and leaves publication time unknown. A supplied publication date must be valid and cannot follow the requested as-of time or its retrieval. An explicit age limit excludes stale sources. Missing dates remain null and appear as gaps.

The model can propose interpretation and disagreements using sources actually quoted in findings. These proposals stay unverified. An unrelated quote cannot support a different factual paraphrase, and model-supplied approval or live-verification fields are rejected.

## Partial collection and failures

Source errors, stale data, duplicate content, missing requested URLs and uncited sources remain visible. Conflicting source quotes stay separately attributed. The server calculates no consensus, threat score or confidence percentage from source count.

Without usable evidence, the server returns a deferred result. A model outage, malformed JSON, forged URL, ambiguous quote or known secret cannot trigger a replacement market claim. Private provider/transport exception messages stay out of results.

Collection accepts at most 16 URLs. Each HTTP response is limited to 1 MiB before normalization and each normalized snapshot to 64 KiB; accepted normalized text totals at most 128 KiB. Oversized responses are rejected instead of silently truncated. The default collector pauses between requests for fair access.

## Human review

A human decides source applicability and professional conclusions. All responses and optional report exports remain unreviewed. Quotation fidelity grants no investment, reserve, legal, publication or memory-promotion authority.
