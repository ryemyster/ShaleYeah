# Let a policy approve routine packets

By default, a person approves every packet before Market records it. You can let a policy approve the routine ones, for example a monthly refresh with the same mandate. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy approves no price deck.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private packet (`record_market_scenarios`) | Yes, under the conditions below |
| Approve a price deck for use, trade, hedge, sign a contract or submit a bid | Never. Market cannot do it |
| Commit capital or publish outside | Never. Market cannot do it |
| Approve a correction, lesson or remembered packet | Never. The enrolled commercial owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Market |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The packet has no blocker: every period has a price on both sides, every price could be converted, and every scenario exists. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the packet is recorded.

## Set it up

You need a working [review with its qualification](EMPLOYEE_WORKFLOW.md#prepare-inspect-and-decide) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Market. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["owner.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your commercial owner has to choose them.**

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
           "employeeId": "market-analyst",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_market_scenarios",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "scenarios.price", "minimum": 50, "maximum": 100 }],
           "scorecard": { "id": "policy.market-analyst-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   MARKET_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Market Analyst record such a packet without a pause in the chat, start it with `MARKET_ANALYST_POLICY_SAVES=enabled`. Market checks everything again either way.

## Limits on a packet

A limit names a number in the submitted work. In a list it has to hold for **every** entry. If a number is missing, a person decides.

| Field | Meaning |
| --- | --- |
| `scenarios.price` | The price of each scenario, in the unit of the mandate |
| `scenarios.basisDifferentialAssumption` | The differential that each scenario assumes |
| `comparison.meanDifferential` | How far the operator's price was from the benchmark on average |
| `comparison.regional.meanOperatorMinusRegion` | How far the operator's price was from the published regional average |

A limit cannot name the unit or the product. Give a policy to one asset whose packets all use the same ones.

## What a policy cannot see

A policy checks conditions. It does not read. It cannot tell whether an assumption is reasonable, whether the benchmark is the right one, or whether the summary says what the numbers say. A model can write a wrong number into its summary, and a policy would not notice. The calculated numbers beside it are always Market's own.

**Use it for a refresh of a packet that the commercial owner has read before,** with the same mandate and scenarios.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Market with `MARKET_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Market refuses its work until you restart it. The content of the stop file is read each time.
