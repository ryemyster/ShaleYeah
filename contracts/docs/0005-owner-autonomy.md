# ADR 0005: an owner's policy may approve private, reversible work

Status: accepted when the PR for [#831](https://github.com/ryemyster/ShaleYeah/issues/831)
merges into develop. It changes [ADR 0003](0003-authority-and-review.md) in one point: the
approver of a protected action can be a person, or a policy that the owner wrote. Everything else
in ADR 0003 still applies.

## Decision

Every protected action needs a person's approval by default. An owner may let a versioned policy
approve one kind of work instead, if all of these hold:

1. **The action is a private record that can be undone.** The code of the server declares this.
   No setting can.
2. **The backend that runs the action decides,** from facts that it established itself. The
   employee, the model, a coordinator, a prompt or a tool argument cannot set, change or widen a
   policy, and cannot approve anything.
3. **Every condition holds, when it is approved and again when it is saved.** If anything is
   missing, unclear or unreachable, the work waits for a person, with the reasons.
4. **The record names the policy.** A policy's approval can never be mistaken for a person's.

## Actions that always need a person

| Consequence | Examples |
| --- | --- |
| `capital-commitment` | Committing money, approving a design or a well |
| `binding-bid` | Submitting an offer |
| `legal-filing` | Filing, clearing title, signing |
| `external-publication` | Sending or publishing outside the operator |
| `record-deletion` | Deleting source records |

This is the floor. A server that does not declare its action's consequence is treated the same
way. The floor is in code, so changing it takes a reviewed pull request and an ADR that replaces
this one. The maintainer asked for a floor to be confirmed at planning; this ADR takes the
proposed one.

## What a policy says

[`autonomy-0.1.0`](../shaleyeah_contracts/schemas/autonomy-0.1.0.schema.json) defines the record.
A policy names the customer, employee and operation, and optionally one asset or one capability of
the task. It has a mode, conditions and an end date.

| Mode | Meaning |
| --- | --- |
| `human_review` | A person decides. This always wins over another policy, so it works as an exception |
| `auto_approve` | The policy approves. The owner finds the work in the review-later list |
| `auto_approve_and_notify` | The same, and the owner is told first. If that fails, a person decides |

| Condition | Checked against |
| --- | --- |
| No open blockers, and the operator's required gates | The submitted work |
| `maxEvidenceAgeSeconds` | The as-of date of every source |
| `limits` | Numbers in the exact proposed action. A missing number fails. In a list, every entry has to hold |
| `maxPerDay` | Approvals in the last 24 hours, including those that were undone |
| `qualification` | The role's current qualification for this exact packet |
| `scorecard` | The [scorecard gate](../../evaluations/docs/scorecards.md) for the model and skills that made this work |

If two policies cover the same work, neither applies.

## Stopping and undoing

- **The stop switch** is one private file. It stops every employee that reads it, or the ones it
  names. It is read before each approval and each save. An approval that was not used yet is taken
  back. A file that is missing or cannot be read means stop.
- **A changed policy** covers only work that is submitted afterwards. An approval by the old
  revision is taken back.
- **A person can decide later.** They can reject work that a policy approved, which removes the
  saved record, or confirm it, which makes it their approval. This works after the task has ended.

## What a policy's approval does not do

- It does not count in scorecards. Otherwise a policy could earn the score that it depends on.
- It does not put work in the employee's [memory](../../sdk/employee/docs/MEMORY.md). A person has
  to confirm the work first.
- It does not replace qualification, source rights or audit.

## Where it is decided

Only the backend that runs the action evaluates a policy. The Python and TypeScript bindings both
check the form of the records, from the same cases. There is deliberately no second evaluator for
employees or coordinators: its answer would grant nothing, and someone would start to trust it.

## Consequences

- Without the autonomy settings, nothing changes for an operator.
- The owner is identified by the operator's local configuration and user account, like the
  reviewer. That protects against the model, not against a hostile program that runs as the same
  user. A hosted deployment must authenticate the owner itself (#822).
- Reviewers see less of the routine work. The daily limit and the review-later list are there so
  that this stays a choice and not a habit.
- Each server opts in by declaring its consequence. Geowiz is the first. The others decide in
  their own issues.

## Alternatives

- **A model that approves:** rejected. A model cannot grant authority (ADR 0003).
- **Approval by the coordinator:** rejected. It delegates tasks, not the owner's rights.
- **The ADK confirmation flag:** rejected. It is a pause in a chat, not a record of who approved
  what.
- **A floor in configuration:** rejected. The one time it matters is when someone is in a hurry to
  change it.
