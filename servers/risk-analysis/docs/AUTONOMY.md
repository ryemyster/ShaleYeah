# Let a policy approve routine appraisals

By default, a person approves every appraisal before Risk Analysis records it. You can let a policy approve the routine ones, for example a monthly refresh with the same risks. It is off until you set it up, you can stop it at any moment, and you can undo what it approved.

**An approval by a policy accepts no risk.** It only lets a private record be kept, and it is labelled as an approval by the policy and not by a person.

## What a policy may approve
| Action | May a policy approve it? |
| --- | --- |
| Record a private appraisal (`record_risk_assessment`) | Yes, under the conditions below |
| Accept a residual risk, or grant a waiver | Never. Risk Analysis cannot do it |
| Change the risk policy or one of its limits | Never. Only the operator, with a new policy file |
| Certify compliance, commit capital or publish outside | Never. Risk Analysis cannot do it |
| Approve a correction, lesson or remembered appraisal | Never. The enrolled risk owner does this with a command |
| Change this approval policy or the stop switch | Never. Only the owner, on the machine of Risk Analysis |

[ADR 0005](../../../contracts/docs/0005-owner-autonomy.md) sets this floor. No setting changes it.

## Conditions that always apply
- The appraisal has no blocker: every required category is there, no evidence is missing or conflicting, and no limit of the risk policy is exceeded. One with a blocker cannot even be submitted.
- The installed evaluation passed for this exact packet.
- The sources are current, and your right to use them has not ended.

All of this is checked again when the appraisal is recorded.

## Set it up
You need a working [review with its qualification](INTEGRATION.md#enrolled-human-review) first.

1. Write the stop switch, a private file (`0600`):

   ```json
   { "version": "0.1.0", "kind": "autonomy-stop", "stopAll": false, "stoppedEmployees": [] }
   ```

2. Add `autonomy` to `review` in the private binding, and restart Risk Analysis. `scorecardConfigFile` and `notifyFile` are optional.

   ```json
   "autonomy": {
     "ownerIds": ["risk.jane"],
     "stopFile": "/absolute/private/stop.json",
     "scorecardConfigFile": "/absolute/private/scorecards.json",
     "notifyFile": "/absolute/private/approvals.jsonl"
   }
   ```

3. Write the policy. The numbers show the format. **They are not recommendations. Your risk owner has to choose them.**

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
           "employeeId": "risk-analyst",
           "assetId": "your-asset",
           "capability": null
         },
         "operation": "record_risk_assessment",
         "mode": "auto_approve",
         "conditions": {
           "qualification": "live",
           "maxEvidenceAgeSeconds": 2592000,
           "maxPerDay": 5,
           "limits": [{ "field": "summary.expectedLoss", "minimum": null, "maximum": 100000 }],
           "scorecard": { "id": "policy.risk-analyst-scorecard", "revision": "r1" }
         },
         "expiresAt": "2027-03-31T00:00:00Z"
       }
     ]
   }
   ```

4. Set it. An empty `policies` list ends it.

   ```sh
   RISK_ANALYSIS_CONFIG_FILE=/absolute/private/binding.json \
     node examples/review.mjs autonomy /absolute/private/policy.json
   ```

5. To let the Risk Analyst record such an appraisal without a pause in the chat, start it with `RISK_ANALYST_POLICY_SAVES=enabled`. Risk Analysis checks everything again either way.

## Limits on an appraisal
A limit names a number in the submitted appraisal. If the appraisal does not have it, for example a correlation without variance, a person decides.

| Field | Meaning |
| --- | --- |
| `summary.expectedLoss` | Expected loss, in the currency of the appraisal |
| `summary.lossQuantiles.p90` | The loss that is not exceeded in 90% of the declared weight |
| `summary.probabilityLossAtOrAbove` | The declared probability of a loss at or above the threshold, as a fraction: `0.1` is 10% |

A limit cannot name the currency or the period. Give a policy to one asset whose appraisals all use the same ones. These limits come on top of the operator's risk policy and never replace it.

## Stop, look and undo
The stop switch, the review-later list (`later`), undoing or confirming an approval, and the reasons in `waitsForPerson` are the same for every employee. See [Geowiz's guide](../../geowiz/docs/AUTONOMY.md#why-does-it-still-wait-for-a-person), and use the `examples/review.mjs` of Risk Analysis with `RISK_ANALYSIS_CONFIG_FILE`.

If you change one of the files under `autonomy` in the binding, Risk Analysis refuses its work until you restart it. The content of the stop file is read each time.
