# Let an employee remember approved work

An employee can use findings from its earlier tasks, if a person approved them. Without this
setup, every task starts with no memory of the others.

## What it remembers

- **Only approved work.** A reviewer adds one finding at a time, after deciding on it in the
  review system. A draft, a chat answer or a model's own idea never becomes a memory.
- **For one customer and one employee.** Another customer or employee cannot open it. A finding
  stays with the asset it came from, unless the reviewer keeps it for every asset.
- **With its origin.** The employee gets the finding with the task, review decision and source
  revisions behind it, and is told that it does not replace the current task's evidence.

The employee has no tool to add, change or delete a memory. Only the enrolled reviewer can, with
the command below.

## Set it up

Write a private settings file (`0600`):

```json
{
  "version": "0.1.0",
  "owner": { "customerId": "your-customer", "employeeId": "geologist" },
  "directory": "/absolute/private/geologist-memory",
  "auditFile": "/absolute/private/geologist-memory/audit.jsonl",
  "localReviewer": { "uid": 501, "subjectId": "reviewer.jane" },
  "reviewerIds": ["reviewer.jane"],
  "sources": [
    { "usagePolicy": { "id": "policy.operator-data", "version": "r1" }, "export": false }
  ],
  "policy": { "id": "policy.employee-memory", "version": "r1" },
  "retention": { "policy": { "id": "policy.memory-retention", "version": "r1" }, "seconds": 31536000 },
  "maxEntries": 1000,
  "maxRecalled": 8
}
```

| Field | Meaning |
| --- | --- |
| `localReviewer` | Your user ID on this machine (`id -u`), and your name in the review system |
| `reviewerIds` | People whose approvals count |
| `sources` | Source licences that allow a conclusion to be kept for later tasks. `export` says if it may also leave this machine |
| `retention` | How long a memory lasts. It is never extended |
| `maxRecalled` | The most memories that one question can bring in |

For the Geologist, set `GEOLOGIST_MEMORY_CONFIG_FILE` to this file when you start
[its service](SERVICE.md).

## Keep a finding

1. Approve it in the review system, then write its packet to a new private file. For Geowiz:

   ```bash
   node examples/review.mjs inspect REVIEW_ID /absolute/private/approved.json
   ```

2. Keep it:

   ```bash
   uv run python -m shaleyeah_employee.memory --settings /absolute/private/memory.json \
     remember /absolute/private/approved.json
   ```

   Add `--every-asset` for a finding that is not about one asset.

It is refused if the approval is not for exactly this revision, the file was changed, the review
has expired, or a source licence does not allow it. Delete the packet file afterwards.

| Command | What it does |
| --- | --- |
| `list` | Shows what is remembered and its state, without the text |
| `forget ID` | Deletes a finding for good, in every revision. It cannot be added again |
| `export NEW_FILE` | Writes what the licences allow to a new private file |
| `purge` | Deletes what has reached the end of its retention |

Approved [lessons](LEARNING.md) are kept here too, and `forget` removes them the same way.

## When a memory is not used

Every use checks it again. It is left out when:

- a newer revision of one of its sources has been read (`superseded`)
- a newer approved revision of the finding exists (`superseded`)
- this task may not use one of its sources, or the source is too old for this task's policy
- it was forgotten, or its retention ended

An answer that used it is then hidden from the conversation too, and the task goes on without
both. Text that a person already read or copied cannot be taken back.

The finding itself is stored once, in the memory folder. Task folders hold only references to it.
Deletions are kept in a second file, so restoring an old copy of the memories does not bring a
forgotten finding back. Back up both files together, and never restore an old deletion file.

`ContextCatalog.put_shared` is something else: it hands one approved product to one task, and
stays in that task.

## How well it finds things

It looks for the words of the question in the findings, and ranks them with the BM25 formula.
Measured with 16 made-up questions and 12 made-up findings, at most 4 results each:

| Question uses | Relevant findings returned | Other findings returned |
| --- | ---: | ---: |
| words | 9 of 9 | 7 |
| id | 2 of 2 | 6 |
| other words | 0 of 4 | 1 |
| no answer | 0 of 0 | 1 |

So it is reliable when people use the same terms as the finding, and blind when they do not:
"How salty is the brine?" does not find "produced water salinity". The extra results use some
context. When space is short, the task's own evidence and latest exchange go first. A search by meaning would be the next
step, and needs the same measurement on an operator's real findings. A test keeps this table
equal to the measurement.

## Audit

The audit file records who kept, forgot or exported what, which memories each task recalled, and
why one was refused. It never holds the text of a finding or a question. If it cannot be written,
nothing is kept or recalled.
