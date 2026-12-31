# Risk source contract
Three JSON documents are required. Up to 13 [tables of past events](#past-events) or further JSON documents may stand next to them. They use domain version `0.1.0`, the existing JSON source envelope `0.2.0` and employee records `0.1.0`. Source metadata is not a professional certification.

Each document declares a three-letter uppercase `currency` and UTC `horizon.start/end`; these must agree. No exchange conversion or period inference occurs. Exact source bytes have a SHA-256 hash, byte length, source revision, as-of time, task/customer/asset/employee scope and permitted usage policy in their source envelope.

## Register
`entries` contains 1–64 hazards. Each has `riskRef`, category, statement, consequence, severity and `severityBasis`, evidence state/references, conflicts, and mitigation state/owner/nullable verification reference.

Categories are geological, technical, economic, regulatory, environmental and operational. Severity is low, medium, high, critical or unknown. Missing evidence, conflicting evidence and unknown severity stay explicit. The operator attests upstream specialist review and rights; referenced statements are not independently validated field truth.

## Operator policy
The policy declares `policyRef`, required categories, escalation severities, maximum unmitigated severe risks, maximum expected loss, maximum tail probability and a loss threshold. Values are explicit; no default risk score or acceptance limit is supplied.

A verified mitigation requires a verification reference. Coverage retains severe hazards even when the model assigns them zero occurrence probability. Missing categories/evidence, conflicts, unknown severity and exceeded limits produce canonical work blockers.

## Complete joint scenarios
The third document is `{"version":"0.1.0","models":[...]}`. Up to 32 models each declare:
- `modelRef`, `method: "complete-joint-scenarios-v1"`, positive `totalWeight`, `exhaustiveWithinDeclaredModel: true`;
- explicit `dependenceBasis`, at least one limitation, currency and horizon;
- 1–512 states with exact `stateRef`, integer `weight`, occurring `riskRefs` and nonnegative `residualLoss`.

Weights are 0–1,000,000,000 and must sum exactly to the declared total (at most 512,000,000,000). Losses are at most 1,000,000,000,000 currency units. The connector configuration declares the unit of `models.states.residualLoss` in the same currency; a field that the file does not have is refused. The loss is the total for that joint state; overlapping marginal consequences are not silently added.

References must resolve to current register revisions. Duplicate risk/state/model identities and incomplete mass are rejected. Reference IDs/revisions use canonical identifier characters; model IDs are limited to 96 characters to leave room for derived finding IDs. Combined source bytes are bounded to 8 MB. See [executable schema](../src/joint-scenarios.ts) for all limits.

These are complete states within a declared model, not a claim that every real-world outcome is known. Unsupported Monte Carlo sampling, incomplete marginal inputs, inferred independence, field probability calibration and financial NPV/IRR must defer.

## Past events
A CSV table can support what the register says, for example the recorded earthquakes near an asset. `evidenceRefs` of a risk names it by ID and revision. If the revision is not the supplied one, the work stops with `evidence_revision_mismatch`.

`read_risk_inputs` returns the number of events, the first and the last day, and the lowest and highest value of each amount that has a declared unit. The table is part of the evidence of the work, and the reviewer sees it. It never changes a loss, a probability or a limit. [Import a published table](PUBLIC_DATA.md).

## What the tools show
`read_risk_inputs` and `compare_risk_scenarios` return values for reading:

| Value | How it is shown |
| --- | --- |
| Risks | The most severe one first, with what can happen, the consequence, the mitigation and who has to deal with it. At most 20, and long texts are cut |
| Limits | Each limit beside its value, under `exceeded` or `kept`. An exceeded one says by how much |
| Loss | The average, P10, P50, P90, and the largest declared loss with the risks that cause it |
| Risks together | For each pair the weight of the outcomes with both, and whether that is more or less often than by chance. Also how often no risk, one or more of them happen at once |
| Comparison | What separates each model from the others: the outcomes, their weights, the losses, and the differences. With more than four models, only from the first one |

`compare_risk_scenarios` without `modelIds` takes every declared model. A name that nobody declared is refused with `wrong_model_name` and the declared ones. Values are rounded. The draft holds every value as it was calculated, and only the draft is reviewed.

## Name the three files
Every file is read through the [shared connector runtime](../../../connectors/README.md). It checks the current grant, the hash, the age and the format, and records each read or refusal in the audit file. Nothing replaces a file that it refuses.

`connectorConfiguration` in the private binding is the [standard connector configuration](../../../connectors/README.md#configuration-versions) 0.2.0, with the three `json` sources in one private folder, and any table of past events as a `csv` source:

```json
"transport": {
  "ref": { "id": "operator-file", "version": "0.1.0" },
  "settings": { "workspaceRoot": "/absolute/private/exports" }
},
"auth": null,
"sources": [
  {
    "locator": "scenarios.json",
    "format": "json",
    "units": [{ "field": "models.states.residualLoss", "unit": "USD", "origin": "operator-declared" }],
    "evidence": { "id": "evidence.scenarios", "revision": "<SHA-256 of the file>", "...": "..." }
  }
]
```

The register and the policy declare no units: `"units": []`. The grant in the same configuration says who may read which source, and until when.
