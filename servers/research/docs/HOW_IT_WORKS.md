# How it works

The agent starts with a question and a permitted source inventory. It reads details only when needed, chooses literal excerpts and asks the backend to resolve citations. The backend returns exact source locations and checks the proposed packet against current source revisions.

The packet shows what each source reported, where coverage is missing, which sections are identical and what known disagreements remain. An optional interpretation is marked unverified. The human research owner reviews applicability and chooses whether to record the exact private packet. Revisions and revoked access require fresh work and review.

## Host-selected HTML collection

The separate collection utility converts host-selected HTML to plaintext. It
reads each markup region forward instead of repeatedly searching the same
remaining input with regular expressions. Comments, declarations and excluded
script/style/form content are omitted; quoted `>` characters do not end a tag.
Unterminated markup or excluded content suppresses its incomplete tail. Safe
entities are decoded once, while angle-bracket entities remain encoded.

This is conservative text extraction, not a browser DOM or a general HTML
sanitizer. The host still owns URL/network policy, source rights and review of
whether the extracted text is suitable evidence. The collection utility is not
a model-visible fetching tool. Response bytes are capped at 1 MiB, normalized
text at 64 KiB, and an oversized response produces an error rather than a
successful truncated source. Retrieval time does not establish publication time.

See [architecture](ARCHITECTURE.md) for the source/context/review boundaries and [local testing](LOCAL_TESTING.md) for executable controls.
