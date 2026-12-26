# Issue delivery

Each issue moves through implementation, verification, review and its own PR into
`develop`. At most **two issues** are active at the same time, for example one for
each of two agents. Issue dependencies determine the order: an issue starts after
everything it depends on is merged and complete.

## Setup for Codex, Antigravity and Claude Code

From the repository root, with Git, Node >=26, the root `packageManager` pnpm
version and authenticated `gh`. Use [Getting Started](GETTING_STARTED.md) for
locked workspace/package dependencies before installation:

```sh
pnpm sdlc install
pnpm sdlc status
```

The installer enables tracked `scripts/git-hooks/pre-commit` and `pre-push`
through this clone's `core.hooksPath`. It records and chains the previous hook
directory, including the maintainer's existing `.agents/hooks` quality checks.
It preserves existing local instructions and refuses to overwrite an unrelated
`sdlc` skill. Re-running the installer is safe.

The same short skill is installed at `.agents/skills/sdlc/SKILL.md` for Codex and
Antigravity, and `.claude/skills/sdlc/SKILL.md` for Claude Code. This clone's
`.claude -> .agents` symlink is supported. Reload a coding agent if it has cached
its skills. In Codex invoke `$sdlc`; in Antigravity or Claude Code invoke `/sdlc`,
or ask the agent to follow the SDLC skill. All three use the same CLI and Git
guards; their prompts do not implement separate delivery rules.

The adapter locations follow [Codex skills documentation](https://learn.chatgpt.com/docs/build-skills),
[Antigravity skills documentation](https://www.antigravity.google/docs/skills/),
and [Claude Code skills documentation](https://code.claude.com/docs/en/skills).
Personal runtime files stay ignored. Shared policy and implementation stay in
tracked `CONTRIBUTING.md`, this document and `scripts/`.

## Deliver one issue

1. Verify that the GitHub issue is open, its plan is approved and its dependencies
   have completed. Start it before implementation:

   ```sh
   pnpm sdlc start 664 mvp-delivery-plan
   ```

   Start checks that fewer than two issues and implementation PRs are open, fetches
   `origin/develop`, safely fast-forwards local `develop`, and creates
   `issue-664-mvp-delivery-plan` at that exact SHA. It requires clean tracked
   files; untracked files are retained and Git refuses any checkout that would
   overwrite them. It never resets or force pushes. Branch name collisions stop
   the command before it switches branches.

2. Write failing tests, implement only the issue, remove displaced code, update
   affected docs and the changelog, and perform code review and the required
   package-local verification. Shared workspace or CI changes also require root
   workspace checks. These quality gates still apply independently of delivery
   ordering.

3. Commit and push the active issue branch. Open one PR with base `develop`,
   `Fixes #664`, and this standalone line using the issue's `baseSha` from status:

   ```text
   SDLC-Base: <40-character develop SHA recorded at start>
   ```

   Wait for green checks and complete review before merging through GitHub.
   Do not mark the issue complete just because the PR is open.

   Write the complete PR description before opening the PR. Editing the
   description later re-runs CI, and GitHub cancels the run already in progress.
   Since #987, completion judges only the newest run of each check, so a replaced
   run no longer blocks it. The re-run still costs a full CI cycle. Do not re-run a
   cancelled PR run after the PR has merged: its develop-order check then fails
   because develop has moved, and that failure becomes the newest run.

4. After merging, wait for the push CI on the merged commit, verify the issue's
   acceptance criteria, then run:

   ```sh
   pnpm sdlc complete <merged-pr-number>
   ```

   Complete verifies the exact issue branch head, PR base, merged state,
   fetched develop ancestry and the newest run of every check reported on the
   current PR. GitHub keeps older runs of a check on the same commit (for
   example a run cancelled because a newer one started); those are ignored. If
   two runs of a check started at the same time, the failing one counts. For the
   merged commit it requires successful push runs for `ci.yml`, `codeql.yml` and
   `gitleaks.yml`, and successful `PR checks` and other checks in those push suites.
   Other push workflows also must succeed. A different release PR or background
   dependency job sharing that SHA cannot change this delivery's result. The
   workflow file paths are defined in `MERGE_WORKFLOWS` in `scripts/sdlc.mjs`;
   update that list when renaming or replacing a required merge workflow.
   Completion fast-forwards develop, closes the issue
   with merge evidence, records completion and releases its slot. Missing,
   failed or pending checks keep it active. The next `start` fetches develop
   again and branches from its current SHA. The tool does not merge PRs or
   release to `main` automatically.

A reopened issue follows the same sequence with a new branch slug.

## Work on two issues at once

Each issue has its own worktree, because one worktree holds one branch:

```sh
git worktree add --detach ../ShaleYeah-second origin/develop
cd ../ShaleYeah-second && pnpm install --frozen-lockfile
pnpm sdlc start 665 another-issue
```

When one PR merges, the other is based on an old `develop`. Branch protection and
the delivery gate then refuse it, so that nothing merges that was not tested
together. In the worktree of the other issue:

1. Run `pnpm sdlc sync`. It merges the new `develop` into the branch and records the
   new base. If files conflict, resolve them, commit the merge and run it again.
2. Repeat the package checks that the merged change can affect.
3. If the PR is open, put the new `baseSha` in its `SDLC-Base` line, then push. The
   push starts CI again.

Changelogs do not conflict: Git keeps the entries of both. Run `complete` in the worktree of the issue that merged. Two issues that change the
same files cost a conflict at each merge, so choose issues from different packages.

## Enforcement and limits

The GitHub account used for completion needs repository issue write access and
Actions read access. CI's PR-order check uses only its existing read permissions.

The common Git directory holds `sdlc/state.json` and an atomic operation lock.
Worktrees of this clone share it, and `MAX_ACTIVE` in `scripts/sdlc.mjs` is the
limit. A stopped process may leave a
lock; inspect the owning operation before clearing an abandoned empty lock
directory. Completion history and active receipts contain issue numbers,
branches and commit IDs, with no credentials or employee memory.

Pre-commit rejects work outside a registered issue branch or after develop
changes. Pre-push additionally rejects a third implementation PR and pushes to
protected refs, different branch names, tags or deleted refs. Both fetch develop
and fail if the network cannot verify it. Existing quality hooks receive their
original arguments and, for pre-push, the original ref updates on standard input.
Git hooks run for ordinary Git operations from any coding tool.

The first CI job validates develop PRs, and nothing else starts if this fails:
at most two open implementation PRs, a matching issue reference, a recorded current base,
and ancestry containing current develop. PR body edits rerun the gate. Existing
Dependabot proposals are excluded from the active implementation PR count;
any develop merge invalidates the base of the active issues, which then need
`pnpm sdlc sync`. Dependabot PRs still need a current develop ancestor.

The final protected `PR checks` job passes when every selected job passed. The
[CI guide](ci.md) says what is selected.

Local hooks can be disabled by a user, and separate clones do not share the local
receipt before a PR is opened. GitHub branch protection must require `PR checks`,
`Geologist and Geowiz qualification`, CodeQL and secret detection with an
up-to-date branch to enforce delivery and reference quality at merge time. Check
the actual GitHub status names when installing protection. Installation does
not change repository protection settings. The gate cannot prove that an agent
understood the issue, verified acceptance correctly or performed useful review.

## Resume and recovery

- Use `pnpm sdlc status` to find the active issues and their branches.
- For pending merge CI or temporary network errors, fix the underlying condition
  and retry the same command. A failed completion retains the receipt even if
  develop was already synchronized; issue closure is safe to retry.
- If develop advances during implementation, review what was merged, run
  `pnpm sdlc sync`, update the issue's code and tests where needed, and rerun
  verification. Never edit the receipt by hand to skip an unfinished issue.
- If local develop contains unmerged commits or another worktree has it checked
  out, resolve that explicitly. The command will not discard work or displace
  another worktree.
- For initial installation only, `start <issue> <slug> --adopt` registers an
  existing matching issue branch at current develop before its first commit.
  It still verifies the open issue and the limit of two.
- Keep installed hooks synchronized with tracked scripts. To intentionally
  uninstall, restore `core.hooksPath` to `sdlc.previousHooksPath`; preserve any
  active receipt until the issue has been reconciled.

Run the deterministic regression suite with `pnpm test:sdlc`. It uses temporary
repositories, local bare remotes and GitHub fixtures; no API key is required.
Run `pnpm test:ci` for selection, result-gate, fleet registration and workspace-discovery controls with
coverage. These commands do not merge, close an issue or replace hosted checks.
