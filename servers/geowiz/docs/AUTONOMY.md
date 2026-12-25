# Let a policy approve routine findings

By default, a person approves every finding before Geowiz saves it. You can let a policy approve
the routine ones, for example a monthly refresh of logs that you already know. You choose the
conditions, you can stop it at any moment, and you can undo what it approved.

This covers private findings only. Commitments, bids, filings, publication and deletion always
need a person, whatever a policy says. [ADR 0005](../../../contracts/docs/0005-owner-autonomy.md)
explains why.

## Set it up

You need a working [human review](HUMAN_REVIEW.md) with qualification first.

1. **Write the stop switch**, a private file (`0600`) that can serve all your employees:

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. **Add `autonomy` to the review configuration**, and restart Geowiz:

   ```json
   "autonomy": {
     "ownerIds": ["reviewer.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

   The last two are optional. An owner must also be an enrolled reviewer, and can never be the
   employee.

3. **Write your policy.** The numbers show the format. They are not recommendations.

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "monthly-refresh",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "geologist",
           "assetId": null,
           "capability": null
         },
         "operation": "save_finding",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "confidence", "minimum": 0.7, "maximum": null }],
           "scorecard": { "id": "policy.geologist-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

   `limits` checks numbers in the finding itself: `confidence`, or your own values such as
   `metadata.netFeet`. A finding without that number goes to a person. In a list, the limit has to hold
   for every entry.

4. **Set it:**

   ```bash
   GEOWIZ_REVIEW_CONFIG_FILE=/absolute/private/review.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

   It replaces the earlier policies and covers findings submitted from now on. An empty `policies`
   list ends autonomy.

5. **Let the Geologist save without a pause in the chat:** set `GEOLOGIST_POLICY_SAVES=enabled` for
   the Geologist. Without it, the chat still asks a person, even for a finding that a policy
   approved. Geowiz checks everything again either way.

## Ask for a good record first

`scorecard` lets the policy approve only if the model and skills that made the finding have done
well on work that people reviewed. Write `scorecards.json`:

```json
{
  "version": "0.1.0",
  "pythonExecutable": "/absolute/path/to/the/geologist/.venv/bin/python",
  "storeDirectory": "/absolute/private/scores",
  "customerId": "your-customer",
  "runsFile": "/absolute/private/state/service/runs.jsonl",
  "policyFile": "/absolute/private/scorecard-policy.json"
}
```

The [scorecards guide](../../../evaluations/docs/scorecards.md) explains the store and its policy.
Approvals by a policy never count in the scores, so keep reviewing some work yourself. With
`"scorecard": null`, the policy relies on qualification alone.

## Why does it still wait for a person?

The review status gives the reasons in `waitsForPerson`.

| Reason | Meaning |
| --- | --- |
| `no_policy`, `human_review_policy`, `ambiguous_policies` | Nothing covers it, you asked for a person, or two policies cover it |
| `policy_expired`, `submitted_before_policy` | The policy ended, or is newer than the finding |
| `switched_off` | The stop switch is on |
| `open_blockers`, `stale_evidence`, `outside_limits`, `daily_limit` | A condition does not hold |
| `open_questions` | The work asks its reviewer to decide something. Title packets and legal memos can |
| `qualification_…` | The evidence for this packet is missing, not enough or did not pass |
| `scorecard_…` | The record is too small, got worse or could not be read |
| `human_only_action` | This action always needs a person |
| `verification_unavailable`, `notification_unavailable` | A file, check or notification could not be reached |

Qualification evidence usually comes after the submission. Geowiz looks again each time the status
is read, so the finding does not have to be submitted twice.

## Stop, look and undo

- **Stop everything:** set `stopAll` to `true` in the stop file, or add an employee ID to
  `stoppedEmployees`. It takes effect on the next approval or save, also for a finding that was
  approved and not saved yet. If the file is missing or damaged, everything stops.
- **See what a policy approved:** `node examples/review.mjs later`
- **Undo one:** `node examples/review.mjs decide REVIEW_ID PACKET_DIGEST reject REASON_FILE`. This
  also removes the saved finding.
- **Confirm one:** the same with `approve`. It becomes your approval. Only then can it go into the
  Geologist's memory or count in its scores.

Every change of policy, attempt to change one, approval, refusal and withdrawal is in the review
audit.
