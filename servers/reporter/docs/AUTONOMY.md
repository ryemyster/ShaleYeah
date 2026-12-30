# Let a policy approve routine reports

By default, a person approves every report before the Reporter keeps it. You can let a policy approve the routine ones, for example a weekly status report. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy publishes nothing.** It only lets a report be kept in the private place, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Keep a private report (`release_report`) | Yes, under the conditions below |
| Publish it or send it to anybody | Never. The Reporter cannot do it |
| Certify reserves, or decide about an investment | Never. The Reporter cannot do it |
| Approve a correction, lesson or remembered report | Never. The enrolled report owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of the server |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The report has no conflict and no old evidence. With one, it cannot even be submitted.
- The installed evaluation passed for this exact report.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the report is kept.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart the Reporter server. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["report.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. The report owner has to choose them.**

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "weekly-status",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "reporter",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "release_report",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [],
           "scorecard": { "id": "policy.reporter-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   REPORTER_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Reporter employee release such a report without a pause in the chat, start it with `REPORTER_POLICY_SAVES=enabled`. The server checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether a summary is fair, whether the right findings stand first, or whether a report fits its audience. So:

- **A report with an unknown value always waits for a person,** and so does one that rests on work that only a policy approved. The reason is `open_questions`. Otherwise two policies in a row could let work through that nobody has looked at.
- A finding has another ID in each report, so leave `limits` empty.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of the Reporter with `REPORTER_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, the server refuses its work until you restart it. The content of the stop file is read each time.
