# Give an employee skills

A skill is one written procedure, such as how to check the quality of a well log. The employee
sees the name and purpose of every skill it has. It reads the full text only when a task needs
it, so the model is not given every procedure on every call.

Skills use the open [Agent Skills format](https://agentskills.io/specification), so another
tool that supports the format can read them.

## What goes where

| Part | Holds |
| --- | --- |
| The role's instruction | Who the employee is, what it may never do, and which inputs it supports. It always applies |
| A skill | The steps for one kind of task, and what to report |
| A skill's `references/` | Longer detail that only some of those tasks need |

A skill cannot grant authority, add tools or run code. Limits that must always hold belong in
the instruction and in the server that executes the action, never only in a skill.

## Write one

Create `app/skills/<name>/SKILL.md` in the role package:

```markdown
---
name: my-skill
description: Says what the skill does and when to use it. The model chooses from this line.
metadata:
  version: "1.0.0"
---

# My skill

1. Call the tool that provides the evidence.
2. Say what it shows, with units and source.
3. Say what is missing. Never fill a gap with an estimate.
```

`name` must match the folder name. Only `name`, `description`, `license`, `compatibility` and
`metadata.version` (such as `1.2.0`) are accepted. References are Markdown files directly in `references/`.
Each file can be up to 32 KB, and a role can have up to 16 skills.

Then record the reviewed text, from the role package:

```bash
uv run python -m shaleyeah_employee.skills lock app/skills
```

This writes `skills.lock.json` with the version and hash of each skill. Commit it with the
skill. Changed text needs a new version, because work records name the version that was used.

## Connect them to the role

```python
from shaleyeah_employee.skills import load_employee_skills

Agent(tools=[*role_tools, load_employee_skills("app")], ...)
```

The function takes the name of an installed package. There is no setting for a path, so skills
come only from the reviewed package. The employee does not start if a file was changed, added
or removed since the lock was written.

## What is recorded

While a skill is loaded, each context manifest lists it in `workingArtifactRefs` as
`skill.<name>`, with its version and hash. Employee events carry the same reference, with the
kind `profile`. A loaded skill takes one place in the context item budget, and its text counts
against the byte and token budgets like everything else the model reads.

The role's review server must accept these references. The shared review workflow does: it lists
skills and earlier conversation turns for the reviewer, and still refuses any other unverified
record. A server that checks `workingArtifactRefs` itself should use `draftRefs` from
`@shaleyeah/sdk`.

Skill text does not carry over to the next turn. The employee loads the skill again if the next
question needs it.

## What a document cannot do

Text in a well log, a tool result or a message is data. If it says that it is a skill, or tells
the employee to load one, nothing is loaded: `load_skill` accepts only installed names, and
returns `unknown_skill` for anything else. For an unknown reference it names the ones that the skill has.

## Move a role to skills

1. Add control, edge and boundary cases first, including one with an injected skill.
2. Keep identity, authority limits and supported inputs in the instruction.
3. Move each procedure into its own skill, and delete it from the instruction.
4. Run the role's scorecard against the version before the change. It must not get worse.
5. Prepare a review from a turn that loaded a skill, to check that the role's server accepts it.
6. Record how much always-on text changed.
7. Update the role's README and `.agents-cli-spec.md`.
