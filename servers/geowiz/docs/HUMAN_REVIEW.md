# Review and resume a Geologist finding

The employee can prepare a geological draft. An enrolled human inspects the
actual evidence, assumptions, reported evaluation failures and proposed save.
Geowiz then permits only that exact private save. This does not certify geology,
publish shared knowledge, export data or commit capital.

The primary employee mode is **Stand-alone Agent with Progressive Disclosure
(Skills)**. Review is a deterministic business-state adapter around ADK, rather
than another reasoning agent. SQLite holds immutable packets, decisions,
grants, finding bodies, checkpoints and audit. No cloud service is required.

## Configure the operator boundary

Build Geowiz and complete [source setup](DATA_SOURCES.md) and
[MCP HTTP access](HTTP_ACCESS.md). Use Node 26 or newer.
Keep this database in a dedicated operator-owned directory with mode 0700;
configuration, credentials and files must be owned regular files with mode 0600.
The adapter rejects unsafe directory/file ownership, symlinks and hardlinks.
Use persistent local storage with SQLite locking and fsync semantics.

Add `review` to the [private configuration](DATA_SOURCES.md#prepare-the-operator-configuration):

| Field | Value to supply |
| --- | --- |
| `policy` | The operator-controlled policy described below. Its `task` is the same as the one of the file |
| `localReviewer` | `{ "uid": <your OS user ID>, "subjectId": <enrolled human ID> }` |
| `qualificationConfigFile` | Owned verifier settings and frozen-evidence paths; required for approval and continuation; [setup](../../../evaluations/docs/qualification.md) |
| `autonomy` | Optional: your own [approval policies](AUTONOMY.md) |

List **every** credential file of this employee and server in `sensitiveFiles`. Reviews are kept in
`review/review.sqlite` inside the private `directory`.

The local CLI derives the human from this owned configuration and the current
OS user ID, never from model arguments. It is a single trusted operator setup,
not isolation from hostile programs running as that same OS user. The employee
gets MCP tools without a shell, configuration access or a decision endpoint.
Remote hosts must authenticate/enroll the human independently before invoking
the portable review API; this package does not supply a remote identity service.

The policy is data, so operators can change these limits without editing code:

| Policy field | Meaning |
| --- | --- |
| `version` | `0.1.0`, the adapter configuration version |
| `qualification` | `fixture` (default) or `live`; operational event provenance, not professional quality |
| `id`, `revision` | Policy identity/version; changing policy invalidates prior packets |
| `task` | Actual canonical 0.1.0 TaskAssignment, including current source-byte ArtifactRefs and exact customer/asset/task/employee scope |
| `requester` | Bound employee subject/customer/employee/scopes from the trusted transport configuration; include `geowiz:review`, `geowiz:save` and required source scopes |
| `reviewerIds` | Enrolled human subject IDs; cannot include the employee requester |
| `operation`, `destination` | `save_finding`, `private-reviewed-findings` only |
| `expiresAt`, `revoked` | Current operator authority deadline and revocation |
| `grantTtlSeconds` | 1–86400; packet/grant expires earlier if policy/context does |
| `contextPolicy`, `retentionPolicy` | Exact `{id, version}` matching the reviewed context manifest |
| `allowedUsagePolicies` | Explicit source-use policy versions permitting this scoped private review and retention; read access alone is insufficient |
| `requiredGates` | Always `no-blockers`, `evidence-present` and `eval-present`. A policy that leaves one out is refused with `required_gates` |
| `maxPacketBytes`, `maxRecords` | Packet limit 1024–8000000 bytes, store limit 1–10000 immutable requests |

The task's inputs must match the fetched canonical source ArtifactRefs, not
manually invented hashes. The connector verifies current grants and actual
bytes at preparation, human inspection/decision, status and execution. It declines unverified working
artifacts and shared context. Skills, lessons, earlier conversation turns and findings that the
Geologist remembers are listed in the packet so that you can see what shaped the draft. They are not
evidence for it. Select versions granting this specific private
retention and configure expiry within source retention rights. The caller
cannot add destinations or approve licensed export through metadata.

Restart the launcher after you add the review. The caller then has the scopes of `requester`. Without a
review, submitting and saving answer `review_unavailable`. The policy and the rights to sources are read again
for every step; any other change needs a restart.

You can let a policy of your own approve routine findings instead; see
[autonomy](AUTONOMY.md). Without that setup, a person approves every one.

## Prepare, inspect and decide

The Geologist calls `prepare_geowiz_review` with a finding in its own words:

| It writes | Geowiz adds |
| --- | --- |
| Type, title and summary | The evidence of every source of the task, with hash, date and rights |
| Its own confidence, 0 to 1. Nobody has calibrated it | What it measured itself: for a log the depth range, for another file the number of layers |
| The source that the finding rests on | For a log, what it cannot show, such as net pay or permeability |
| Its assumptions, and what is not known | The label that these are the Geologist's words, which Geowiz did not check |

`draft_geowiz_finding` shows that work without submitting it. A model cannot supply a measurement, evidence, a context
or an evaluation result, and Geowiz refuses work that it did not write (`source_fidelity_mismatch`). It writes the work
again from the current sources whenever a review is read, decided or saved.

The packet names the skills, lessons and earlier turns that the model could read. Its evaluation says `pending`:
Geowiz asks the host's verifier itself, for exactly this work, before it approves and again before it saves. Changed or
missing qualification blocks the save. You can always reject or ask for changes.

If a source was withdrawn, changed or is too old, nothing is submitted, and the reason goes back to the Geologist.

`expected_head` is null for the first request, then the previous `packetDigest`.
Changed content requires a new work revision. The backend compares the head
atomically, prevents rewriting an existing artifact ID/revision and supersedes
older unfinished requests. It computes a digest of sorted-key finite JSON
(`geowiz-review-0.2.0`), preserving array order. Review and execution use those
same server-owned bytes; a caller's claimed digest is not accepted as proof.

Preparation returns a reference-only checkpoint, including `reviewId`,
`packetDigest`, state and expiry. It writes no accepted finding. The human runs
these commands from `servers/geowiz`; secrets are referenced by file paths:

```bash
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json \
  node examples/review.mjs inspect REVIEW_ID /absolute/private/new-packet.json
```

This creates a new private file and refuses to overwrite an existing file.
Inspect its task/inputs, the age of each source (`sourceAges`), source text/provenance, draft findings/assumptions,
uncertainty/blockers, context/evaluation versions, concrete action and expiry.
Keep the packet private and delete the preview within the same retention window.
Write a nonsecret review reason in an owned mode-0600 file, then decide:

```bash
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json \
  node examples/review.mjs decide REVIEW_ID PACKET_DIGEST approve /absolute/private/reason.txt
```

Use `request_changes` or `reject` in place of `approve` when appropriate. Only
approval produces a grant. Inspection and decision are deliberately absent
from the employee's MCP tool inventory. The CLI prints references/state only,
never source content, credentials, the reason or the grant.

Optionally append an owned private JSON measurement file to `decide` containing
`humanReviewSeconds` (0–86400) and/or integer `corrections` (0–1000000). These
are reported by the enrolled human, not estimated from waiting time. Zero stays
zero; absent measurements stay absent. The backend adds `reworkCount` from the
number of prepared revisions in this scoped task. Its transaction stores a
validated, redacted canonical employee review event alongside the decision;
operator audit paging can export that event to the existing event consumer.
No measurement can grant authority or certify model/domain accuracy.

## Resume and recover

**Reviews from an earlier version:** a packet of version 0.1.0 can no longer be approved or saved, because the model
had copied its work. Finish open ones before you update, or let the Geologist submit them again. `outcomes` still lists them,
and memories that you kept stay as they are.

The trusted Python host can use `app.review_supervision.ReviewSupervisor` with
its `MCPClientConfig`. `checkpoint(review_id)` reads durable backend state;
omitting the ID recovers the current task's checkpoint after a lost response.
`resume(review_id)` returns pending/rejected/changes-requested state or executes
one approved save. It does not call a model or treat a confirmation as authority.
The normal ADK `save_geowiz_finding(review_id, packet_digest, grant_id)` keeps its
native confirmation UI and sends only these bound references to Geowiz.

The backend rechecks identity, current policy, reviewer enrollment, exact head,
sources/content and expiry. `save_finding` rejects inline content, boolean
approval, foreign/replayed grants and changed arguments. The SQLite transaction
commits audit preparation, finding, consumed/completed state and outcome together.
Concurrent exact retries return the same result. Interruption before commit
rolls all of them back; restart reads the durable checkpoint. This guarantee is
for this local SQLite save, not arbitrary external systems or replicas.

Native pinned ADK 2.17.1 SQLite pause/resume passes an offline restart control.
[ADK documentation](https://adk.dev/tools-custom/confirmation/#known-limitations)
still marks confirmation experimental and DatabaseSessionService unsupported.
Our durable business approval is independent of that observed UI behavior.
The original draft remains immutable: saving records its decision separately;
it does not overwrite its review metadata or promote it to shared context.

A saved finding stays with its task. To let the Geologist use it in later tasks, run `inspect`
again after the decision and keep the packet with the employee's
[memory command](../../../sdk/employee/docs/MEMORY.md#keep-a-finding). This is the reviewer's
separate choice; approving a finding does not do it.

If you ask for the same change more than once, the Geologist can
[learn from it](../../../sdk/employee/docs/LEARNING.md). Run `inspect` after `request_changes` or
`reject`, before the work is prepared again.

To see how the Geologist does over time, export what happened to every review of this task.
The file has identities, times and your measurements, and no findings or reasons. Export it
before you run the cleanup below, then follow [scorecards](../../../evaluations/docs/scorecards.md).

```bash
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json \
  node examples/review.mjs outcomes /absolute/private/reviews.json
```

To give a saved result to one other employee, for example to the Reporter, share it. The file
holds the approved work, its task and your decision, and neither the sources nor the rest of the
packet. It names the one employee who may use it. Its hash finds a change, but it is no signature.

```bash
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json \
  node examples/review.mjs share REVIEW_ID EMPLOYEE_ID /absolute/private/geology.json
```

Every server's `examples/review.mjs` has this command. See
[how the Reporter uses the file](../../reporter/docs/INPUTS.md#get-reviewed-work).

Expired content is inaccessible. Run the operator cleanup periodically:

```bash
GEOWIZ_CONFIG_FILE=/absolute/private/geowiz.json node examples/review.mjs purge
```

Cleanup erases expired packets, decisions and saved bodies and vacuums SQLite;
minimal expiry/consumption/immutable-revision markers remain. Store capacity
counts those retained requests and stops new preparation when full. Audit is
metadata-only, required and bounded (100000 records by default); capacity or
storage failure blocks operations. Operator APIs can page audit at most 1000
records per call. Do not replace this database with an older backup: restoring
consumed grants or removed sources is unsupported and requires reconciliation
with current authority. Keep current state and connector audit together.

Tests cover real generic MCP plus the human CLI, scoped exact review, source
revocation, changed revisions, gate failures, expiry, restart/concurrency and
transaction rollback. They use offline transport fixtures and do not certify
field geology. The initial [LAS baseline](LAS_REVIEW.md) is research-reviewed;
contributors can improve it. Final human MVP/release acceptance remains separate.
