---
name: sdlc
description: Deliver ShaleYeah issues through develop, at most two at once. Use when starting, resuming or completing issue implementation, including branch and PR work.
---

Read `docs/sdlc.md` for the shared delivery contract and recovery instructions.
Run commands from the repository root. Use `pnpm sdlc status` before work.

1. Confirm the open issue and its approved acceptance criteria. Run `pnpm sdlc start <issue> <slug>` before changes. At most two issues are active, each in its own worktree. Never bypass hooks.
2. Write failing tests, implement that issue, delete displaced code, update affected docs and CHANGELOG, and run the appropriate verification and review gates.
3. Push the active branch and open one PR targeting `develop`. Include `Fixes #<issue>` and `SDLC-Base: <baseSha>` from status. Verify checks and review before merging through GitHub. An open PR does not complete an issue.
4. After the PR merges and its merge CI passes, verify the issue acceptance criteria and run `pnpm sdlc complete <pr>`. This closes the issue, updates develop and releases its slot. An issue starts after everything it depends on is complete.
5. If another PR merged first, run `pnpm sdlc sync` in this issue's worktree, repeat the affected checks, update `SDLC-Base` in the PR and push.

Existing authorization applies. Stop on failing gates and preserve work; never reset, force push, change receipts by hand or skip checks to advance. The command does not merge or release automatically. A reopened issue uses a new branch slug and repeats the same sequence.
