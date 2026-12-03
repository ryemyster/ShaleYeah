# How it works

The agent starts with a question and a permitted source inventory. It reads details only when needed, chooses literal excerpts and asks the backend to resolve citations. The backend returns exact source locations and checks the proposed packet against current source revisions.

The packet shows what each source reported, where coverage is missing, which sections are identical and what known disagreements remain. An optional interpretation is marked unverified. The human research owner reviews applicability and chooses whether to record the exact private packet. Revisions and revoked access require fresh work and review.

See [architecture](ARCHITECTURE.md) for the source/context/review boundaries and [local testing](LOCAL_TESTING.md) for executable controls.
