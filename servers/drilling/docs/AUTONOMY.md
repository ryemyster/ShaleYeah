# Let a policy approve routine packets

By default, a person approves every packet before Drilling records it. You can let a policy approve the routine ones, for example a monthly refresh with the same design. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy approves no design and no operation.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private packet (`record_drilling_packet`) | Yes, under the conditions below |
| Approve a design, sign an AFE, spud, change a mud weight or start field work | Never. Drilling cannot do it |
| Commit capital or publish outside | Never. Drilling cannot do it |
| Approve a correction, lesson or remembered packet | Never. The enrolled drilling engineer does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Drilling |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The packet has no blocker: every required document, hazard, offset, quoted line and phase is there and counts, every question has a quoted answer, and there is no exception. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the packet is recorded.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Drilling. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["engineer.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your drilling engineer has to choose them.**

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
           "employeeId": "drilling-engineer",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_drilling_packet",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "schedules.phases.sequence", "minimum": null, "maximum": 4 }],
           "scorecard": { "id": "policy.drilling-engineer-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   DRILLING_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Drilling Engineer record such a packet without a pause in the chat, start it with `DRILLING_ENGINEER_POLICY_SAVES=enabled`. Drilling checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether an observation is right, whether a casing or mud design is sound or whether an offset really compares. So:

- **A packet with an exception or a question for the reviewer always waits for a person.** The reason is `open_questions`.
- A cost, a depth or a number of days is an exact fraction such as `450000/1` and no number, so no limit can name one. Such a limit sends every packet to a person.

| Field | Meaning |
| --- | --- |
| `schedules.phases.sequence` | The place of a phase in the supplied order, counted from 0. A maximum of the last one that you know sends a packet with a further phase to a person |

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Drilling with `DRILLING_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Drilling refuses its work until you restart it. The content of the stop file is read each time.
