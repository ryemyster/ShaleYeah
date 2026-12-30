# Let a policy approve routine dispositions

By default, a person approves every disposition before QA records it. You can let a policy approve the routine ones, for example a request to repair minor defects in the monthly file. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy waives no defect and certifies no data.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private disposition (`record_disposition`) | Yes, under the conditions below |
| Correct data, change a rule, certify data or release work | Never. QA cannot do it |
| Commit capital or publish outside | Never. QA cannot do it |
| Approve a correction, lesson or remembered disposition | Never. The enrolled data owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of QA |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The disposition is one that the owner's disposition policy allows. Any other cannot even be drafted.
- The installed evaluation passed for this exact disposition.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the disposition is recorded.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart QA. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["data.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your data owner has to choose them.**

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "monthly-repairs",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "quality-assurance",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_disposition",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [],
           "scorecard": { "id": "policy.quality-assurance-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   QA_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Quality Assurance employee record such a disposition without a pause in the chat, start it with `QUALITY_ASSURANCE_POLICY_SAVES=enabled`. QA checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether a rule is the right one, whether a reason is true or what caused a defect. So:

- **An exception, a critical defect and a rule that did not run always wait for a person.** The reason is `open_questions`. So a policy can cover only a repair or a delay of major and minor defects, with every rule tested.
- The disposition has no number that is useful as a limit, so leave `limits` empty.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of QA with `QA_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, QA refuses its work until you restart it. The content of the stop file is read each time.
