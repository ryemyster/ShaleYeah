# Let a policy approve routine packets

By default, a person approves every packet before Development records it. You can let a policy approve the routine ones, for example a weekly refresh of the reported progress. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy adopts no plan.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private packet (`record_development_packet`) | Yes, under the conditions below |
| Adopt a plan, sanction a project, sign an AFE, commit a vendor or start field work | Never. Development cannot do it |
| Commit capital or publish outside | Never. Development cannot do it |
| Approve a correction, lesson or remembered packet | Never. The enrolled asset owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Development |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The packet has no blocker: every required activity, well, rate, permit window and report is there and fits together, every question has a quoted answer, and there is no exception. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the packet is recorded.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Development. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["assets.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your asset owner has to choose them.**

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "weekly-progress",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "development-planner",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_development_packet",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [],
           "scorecard": { "id": "policy.development-planner-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   DEVELOPMENT_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Development Planner record such a packet without a pause in the chat, start it with `DEVELOPMENT_PLANNER_POLICY_SAVES=enabled`. Development checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether an observation is right, whether a duration is realistic or which option is the better one. So:

- **A packet with an exception or a question for the reviewer always waits for a person.** The reason is `open_questions`.
- A start, a finish, a cost or a percentage is an exact fraction such as `1570/1` and no number, so no limit can name one. Such a limit sends every packet to a person. Development has no plain number that is useful as a limit, so leave `limits` empty.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Development with `DEVELOPMENT_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Development refuses its work until you restart it. The content of the stop file is read each time.
