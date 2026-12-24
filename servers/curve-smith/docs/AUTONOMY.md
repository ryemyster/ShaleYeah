# Let a policy approve routine forecasts

By default, a person approves every forecast before Curve-smith records it. You can let a policy approve
the routine ones, for example a monthly refresh of wells that you already know. It is off until you set it
up, you can stop it at any moment, and you can undo what it approved.

## What a policy may approve

| Action | May a policy approve it? |
| --- | --- |
| Record a private forecast (`record_forecast`) | Yes, under the conditions below |
| Certify reserves | Never. Curve-smith cannot do it |
| Change field controls, or commit capital | Never. Curve-smith cannot do it |
| Publish or send a forecast outside | Never. Curve-smith cannot do it |
| Approve a correction, lesson or remembered forecast | Never. The enrolled engineer does this with a command |
| Change the policy or the stop switch | Never. Only the owner, on the machine of Curve-smith |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply

- The forecast passed the thresholds that your engineer declared for fit and holdout. One that failed
  cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the forecast is recorded.

## Set it up

You need a working review with its qualification first
([review and private save](EMPLOYEE_INPUTS.md#review-and-private-save)).

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Curve-smith. `scorecardConfigFile` and
   `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["engineer.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your engineer has to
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
           "employeeId": "reservoir-engineer",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_forecast",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "forecasts.validation.relativeRmse.value", "minimum": null, "maximum": 0.1 }],
           "scorecard": { "id": "policy.reservoir-engineer-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   CURVE_SMITH_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Reservoir Engineer record such a forecast without a pause in the chat, start it with
   `RESERVOIR_ENGINEER_POLICY_SAVES=enabled`. Curve-smith checks everything again either way.

## Limits on a forecast

A limit names a number in the submitted forecast. It has to hold for **every** forecast and **every** well
in it. If one of them does not have the number, a person decides.

| Field | Meaning |
| --- | --- |
| `forecasts.validation.relativeRmse.value` | Error on the history that was held back, relative to the highest training rate |
| `forecasts.validation.fitRelativeRmse.value` | The same for the history that was fitted |
| `forecasts.validation.trainingCount` | How many observations the fit used |
| `forecasts.modeled.cumulativeProduction.value` | Modeled volume of the average well, in the volume unit of the forecast |

## Stop, look and undo

The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in
`waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person),
and use Curve-smith's `examples/review.mjs` with `CURVE_SMITH_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Curve-smith refuses its work until you
restart it. The content of the stop file is read each time.
