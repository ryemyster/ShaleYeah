# See how an employee does on real work

Tests show that an employee may be used. Scorecards show how it does once people review its
work: how often it is approved, how much rework it needs, and whether that changes with a new
model or skill.

## What counts

Only a person's decision counts as an outcome. A finished turn, a fast answer or a notification
does not, and neither does an approval by the owner's [policy](../../contracts/docs/0005-owner-autonomy.md). Each scorecard covers one employee, one way of working (`conversational`, `autonomous`
or `delegated`), one model and one set of skill versions.

| Field | Meaning |
| --- | --- |
| `reviews` | Requested, decided by a person, approved by a policy, still waiting, and lapsed without a decision |
| `approvalRate` | Approved, of those decided |
| `meanRework` | Earlier revisions that the task needed, on average |
| `medianReviewSeconds`, `meanCorrections` | What the reviewer reported. Unknown when they reported nothing |
| `medianWaitSeconds` | From the request to the decision |
| `escapedDefectRate` | Approved work in which someone found a fault later |
| `evaluationPassRate` | Reviewed work that passed the role's own [scorecard profile](../README.md) |
| `runs` | How the employee's turns ended |
| `clarifications` | Not measured by any host yet, so always unknown |

## Collect the records

Everything stays on the operator's machine. The records hold identities, times and counts. They
hold no findings, reasons, questions or file contents.

1. **Runs.** The [employee service](../../sdk/employee/docs/SERVICE.md) writes
   `service/runs.jsonl` in its state directory: which model and skills each turn used.

2. **Reviews.** The reviewer exports every review of the task. For Geowiz:

   ```bash
   node examples/review.mjs outcomes /absolute/private/reviews.json
   ```

3. **Scorecard results (optional).** The `reports` that the role's evaluation command prints for
   the same work.

4. **Add them** to a private folder, one per customer:

   ```bash
   uv run python -m shaleyeah_employee.scorecards --store /absolute/private/scores \
     --customer your-customer record --reviews /absolute/private/reviews.json \
     --runs /absolute/private/state/service/runs.jsonl
   ```

   Adding the same export again changes nothing. A record that contradicts an earlier one is
   refused. Export reviews before `purge`: decisions survive it, but the link to the model is
   erased with the packet.

5. **Report a fault** that someone found after approval:

   ```bash
   uv run python -m shaleyeah_employee.scorecards --store /absolute/private/scores \
     --customer your-customer defect --work WORK_ID --revision r1 --reported-by person.jane
   ```

## Read them

Write a private policy (`0600`) with what you accept. The numbers below show the format. They
are not recommendations.

```json
{
  "version": "0.1.0",
  "kind": "scorecard-policy",
  "id": "policy.geologist-scorecard",
  "revision": "r1",
  "windowDays": 90,
  "minDecisions": 20,
  "maxUnattributedShare": 0.05,
  "judgeShare": 0.2,
  "limits": {
    "approvalRate": { "bound": 0.8, "mayWorsenBy": 0.1 },
    "meanRework": { "bound": null, "mayWorsenBy": 0.5 },
    "escapedDefectRate": { "bound": 0.02, "mayWorsenBy": null }
  }
}
```

| Command | What it does |
| --- | --- |
| `show --policy FILE` | Prints the scorecards. `--since DATE` looks further back |
| `alerts --policy FILE` | Prints versions that got worse or left their limits. Exit code 2 if there are any |
| `gate --policy FILE --employee ID` | Says whether the evidence supports each version |

A version is compared with the latest earlier one of the same employee, in the same way of
working, that has enough decisions.

## What the gate says

| Result | Meaning |
| --- | --- |
| `passed` | Enough decisions, and every limit is met |
| `regressed` | A limit is broken, or the version is worse than the one before it |
| `insufficient_evidence` | Too few decisions, too much work without a known model, a required score is missing, or a limited value was never measured |

`insufficient_evidence` is never a pass. The gate gives evidence for a decision. It does not
approve work, change a policy or replace a review.

`judgeShare` is the share of works that need a score from the role's judge model. The work's own
ID decides which ones, so nobody can choose them. Limit `evaluationPassRate` to require scores.

## Limits

- Small numbers mislead. Twenty decisions with one rejection fewer is not proof of progress.
- The reviewer's strictness, and how hard the tasks were, also change these numbers.
- It measures agreement with reviewers, not geological truth. Escaped defects help only if
  people report them.
- Every task has its own review export. Work whose reviews were never exported is missing, and
  the store cannot know that.

The rules are in `shaleyeah_evaluations.production`, which reads records and stores nothing. The
control panel (#832) and the hosted pipeline (#822) will use the same rules.
