# Let a policy approve routine packets

By default, a person approves every packet before Research records it. You can let a policy approve the routine ones, for example a monthly look at the same notices. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy approves no publication and nobody's conclusion.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private packet (`record_research_packet`) | Yes, under the conditions below |
| Publish, approve another specialist's conclusion, or give investment, legal or reserves advice | Never. Research cannot do it |
| Commit capital or publish outside | Never. Research cannot do it |
| Approve a correction, lesson or remembered packet | Never. The enrolled research owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Research |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The packet has no blocker: every document that a question needs is there, current and quoted. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the packet is recorded.

## Set it up

You need a working [review with its qualification](INTEGRATION.md#separate-human-workflow) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Research. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["research.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your research owner has to choose them.**

   ```json
   {
     "version": "0.1.0",
     "kind": "autonomy-settings",
     "policies": [
       {
         "id": "monthly-notices",
         "revision": "r1",
         "scope": {
           "customerId": "your-customer",
           "employeeId": "research-analyst",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_research_packet",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [],
           "scorecard": { "id": "policy.research-analyst-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   RESEARCH_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Research Analyst record such a packet without a pause in the chat, start it with `RESEARCH_ANALYST_POLICY_SAVES=enabled`. Research checks everything again either way.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether a document is relevant, whether a report is true or whether two documents contradict each other. So:

- **A packet with a declared disagreement, with any gap in the coverage or with an interpretation always waits for a person.** The reason is `open_questions`. A document whose data date is unknown is a gap too.
- The packet has no number that is useful as a limit, so leave `limits` empty.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Research with `RESEARCH_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Research refuses its work until you restart it. The content of the stop file is read each time.
