# Let an employee learn from corrections

When your reviewer asks for the same change on two tasks, the employee can propose it as a
lesson. Nothing applies until the reviewer approves it. The employee cannot start, approve or
change any of this, and no model writes the lesson: it starts as the reviewer's own words.

## The steps

This uses the settings file from [memory](MEMORY.md#set-it-up). `LEARN` below stands for:

```bash
uv run python -m shaleyeah_employee.learning --settings /absolute/private/memory.json
```

1. **Add corrections.** After you ask for changes or reject work, write the packet to a private
   file, and add it. For Geowiz:

   ```bash
   node examples/review.mjs inspect REVIEW_ID /absolute/private/changes.json
   LEARN note /absolute/private/changes.json
   ```

   Do this before the work is prepared again. The review system keeps only the latest revision open.

2. **See what repeats:** `LEARN propose`. Corrections that say the same on at least two tasks
   become one proposal, with links to every review behind it.

3. **Decide:**

   | Command | What it does |
   | --- | --- |
   | `LEARN approve PROPOSAL` | Keeps it as advice for that asset |
   | `… --text "…"` | Says it more clearly |
   | `… --every-asset` | Uses it for every asset. Required if the corrections came from several |
   | `… --replaces LESSON` | Takes over from an earlier lesson |
   | `LEARN decline PROPOSAL` | Drops it. The same corrections are not proposed again |

An approved lesson is in the employee's memory. The employee gets the lessons for its asset in
every task, up to `maxRecalled`, newest first. To remove one, use the memory command `forget`.

## What a lesson cannot do

- **Give authority.** Grants, approvals and limits are checked where an action runs, whatever a
  lesson says. Text that talks about approving, skipping a review, permissions or credentials is
  also refused, so it never reaches the model. That check is by words. It can refuse a harmless
  sentence, which you can reword, and it is not the protection itself.
- **Count as evidence.** The model is told that a lesson is advice. The review packet lists it for
  the reviewer.
- **Win against another one silently.** A proposal that disagrees with another proposal or lesson
  on the same subject names it in `conflictsWith`. You cannot approve it until you decline the
  other one or replace it.

## How corrections are matched

Two corrections say the same when at least 60% of their key words match, and their numbers and
words like "not" are identical. From 30% they are shown as a possible conflict. It works on
words, so "Give metres, not feet" and "Wrong depth unit" are not matched. Use the same words for
the same correction if you want it noticed.

## Turn a lesson into a skill edit

Advice that holds for everyone belongs in a [skill](SKILLS.md). A skill is reviewed package text,
so an edit goes through the same review and release as code. It is never changed on a running
employee.

1. Write the lesson into a copy of the skill:

   ```bash
   LEARN draft-skill --lesson LESSON --skill las-quality-review \
     --skills app/skills /absolute/private/draft.json
   ```

2. Run the role's scorecard with the installed skill and with the draft, on the same cases. In
   both results, the candidate must be named `skill.las-quality-review` with that version.

3. Use the draft:

   ```bash
   LEARN use-skill --skills app/skills --draft /absolute/private/draft.json \
     --before /absolute/private/before.json --after /absolute/private/after.json
   ```

   If any score is lower, or a case is missing, this prints which ones and changes nothing.
   `--allowed-drop 0.02` accepts small changes in judged scores. If nothing got worse, it updates
   the skill and its lock in your working copy. Open a pull request with it.

4. After the release, [scorecards](../../../evaluations/docs/scorecards.md) follow the new version
   on real work.

`qualification` in the result says what kind of evidence it was. `fixture` results show that
nothing broke. Only `live` results say something about the answers.

## Records

Every step is in the memory audit file, without the text of corrections or lessons. Corrections
stay in `learning.sqlite` in the memory folder until they are decided or their retention ends.
