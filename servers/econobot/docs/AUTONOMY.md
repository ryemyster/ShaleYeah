# Let a policy approve routine scenarios

By default, a person approves every scenario before Econobot records it. You can let a policy approve
the routine ones, for example a monthly refresh with a new price deck. It is off until you set it
up, you can stop it at any moment, and you can undo what it approved.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private scenario (`record_scenario`) | Yes, under the conditions below |
| Commit capital, make an offer or submit a bid | Never. Econobot cannot do it |
| Certify reserves | Never. Econobot cannot do it |
| Publish or send a scenario outside | Never. Econobot cannot do it |
| Approve a correction, lesson or remembered scenario | Never. The enrolled reviewer does this with a command |
| Change the policy or the stop switch | Never. Only the owner, on the machine of Econobot |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- Every source of the scenario is there, and its price deck and ownership agree with what the scenario declares.
  One with a blocked input cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the scenario is recorded.

## Set it up

You need a working review with its qualification first
([review and private save](EMPLOYEE_INPUTS.md)).

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Econobot. `scorecardConfigFile` and
   `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["economist.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your economist has to
   choose them.**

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
           "employeeId": "economist",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_scenario",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "scenarios.economics.npv.value", "minimum": 0, "maximum": 1000000 }],
           "scorecard": { "id": "policy.economist-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   ECONOBOT_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Economist record such a scenario without a pause in the chat, start it with
   `ECONOMIST_POLICY_SAVES=enabled`. Econobot checks everything again either way.

## Limits on a scenario

A limit names a number in the submitted work. It has to hold for **every** scenario in it. If one of them does not
have the number, for example because its IRR is not defined, a person decides.

| Field | Meaning |
| --- | --- |
| `scenarios.economics.npv.value` | NPV, in the currency of the scenario |
| `scenarios.economics.irr.value` | IRR as a fraction per declared period: `0.1` is 10% |
| `scenarios.economics.payback.value` | Payback, in declared periods |
| `scenarios.economics.discountRate` | The discount rate per declared period |

A limit cannot name the currency or the period unit. Give a policy to one asset whose scenarios all use the same ones.
**A high NPV is no reason to spend money.** The policy only lets a private record be kept.

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in
`waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person),
and use Econobot's `examples/review.mjs` with `ECONOBOT_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Econobot refuses its work until you
restart it. The content of the stop file is read each time.
