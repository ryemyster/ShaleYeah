# Let a policy approve routine packets

By default, a person approves every packet before Infrastructure records it. You can let a policy approve the routine ones, for example a monthly refresh of the quotes. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy approves no route and no purchase.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private packet (`record_infrastructure_packet`) | Yes, under the conditions below |
| Approve a route or a layout, build, buy, contract, obtain a right of way or file for a permit | Never. Infrastructure cannot do it |
| Commit capital or publish outside | Never. Infrastructure cannot do it |
| Approve a correction, lesson or remembered packet | Never. The enrolled planning owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Infrastructure |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The packet has no blocker: every required demand, capacity, map layer, quote and requirement is there and fits together, every question has its quotes, and there is no exception. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the packet is recorded.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Infrastructure. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["planning.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your planning owner has to choose them.**

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "monthly-quotes",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "infrastructure-planner",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_infrastructure_packet",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [],
           "scorecard": { "id": "policy.infrastructure-planner-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   INFRASTRUCTURE_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Infrastructure Planner record such a packet without a pause in the chat, start it with `INFRASTRUCTURE_PLANNER_POLICY_SAVES=enabled`. Infrastructure checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether a route is possible, whether a quote is fair or which law applies. So:

- **A packet with a requirement that is under review, blocked or unknown always waits for a person.** The reason is `open_questions`. Only the state `supplied-condition` leaves nothing open.
- Headroom and totals are exact text such as `1500/1` or `2050000.00` and no number, so no limit can name one. Such a limit sends every packet to a person. Infrastructure has no plain number that is useful as a limit, so leave `limits` empty.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Infrastructure with `INFRASTRUCTURE_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Infrastructure refuses its work until you restart it. The content of the stop file is read each time.
