# Bring an agent to the Geologist's standard

The Geologist and its server, Geowiz, are the reference for all fourteen agents. Everything that is not
about geology is shared code, so another agent mostly adds settings, its own knowledge and tests.

Work through one agent at a time, in the order below. Each agent's milestone has one issue for each step.

## What is shared, and what an agent adds

| Step | Shared code does | The agent adds | How it works |
| --- | --- | --- | --- |
| 1. Read sources | Permission, hash, revision and audit for each file | Its sources as settings. Delete the server's own copy of these checks | [Connectors](../connectors/README.md) |
| 2. Live data | HTTPS, S3 and SFTP, with sign-in, and readers for many formats | [Research](#research-the-data-first), then the connection to each source that is chosen | [Network locations](../connectors/README.md#read-from-a-network-location) |
| 3. Any AI model | Model families, key handling and limits | A model file, and a passed check of that model for this role | [Models](model-providers.md), [keys](credentials.md) |
| 4. Run as a service | Sign-in, conversations, restart, chat and web access, and the launcher | [Its role](../sdk/employee/README.md#build-an-employee) and a two-line `app/service.py` | [Service](../sdk/employee/docs/SERVICE.md) |
| 5. The owner's own tools | Which tools are allowed, and pinning them | One sentence: what an attached tool must never do for this role | [Tools](../sdk/employee/docs/TOOLS.md) |
| 6. Skills, if they help | Loading a procedure only when a task needs it | The procedures. Write down the reason if the role does not need any | [Skills](../sdk/employee/docs/SKILLS.md) |
| 7. Memory | Keeping and finding approved work, and dropping it when a source is withdrawn | Who may approve what is kept | [Memory](../sdk/employee/docs/MEMORY.md) |
| 8. Scorecards | Approval, rework, time and cost over time | A baseline and the level that raises an alert | [Scorecards](../evaluations/docs/scorecards.md) |
| 9. Learning | Turning repeated corrections into proposed lessons | A reviewer who approves them | [Learning](../sdk/employee/docs/LEARNING.md) |
| 10. Approval policies | The rules, the limits and the stop switch | Which of its actions may be approved by a policy. All are off at first | [Policies](../servers/geowiz/docs/AUTONOMY.md) |
| 11. Trial | – | A real task, judged by a named expert in the field | The milestone's last issue |

Before step 1, add the agent to `END_TO_END_ON_CHANGE` in `scripts/ci-impact.mjs`. From then on, each change
to it is also tested end to end ([CI guide](ci.md)).

## Research the data first

Search broadly for open-source and government data before you choose a source: agencies, regulators,
geological surveys, universities, open-data portals.

1. **Record each source:** what it holds, how often it changes, the format, how to get it and the terms of use
   as the page states them. Write "not confirmed" where you could not read the page.
2. **Try real files,** and count how many are read correctly. The Geologist did this with 1,561 well logs.
3. **Decide:** now, later or not, with the reason. A maintainer approves the list.
4. **Build the connection** for each one that is chosen, with a small real sample as a test.
5. **Add it to one shared list,** [public data](public-data.md), so that nobody researches a source twice. It has the
   sources of every agent whose milestone has started.

To keep a part of published files as one private source, use `openSourceImport` of the SDK. Curve-smith's
`import-production.ts` and Econobot's `import-public-data.ts` add only what they select. For a published CSV table, `collectTable`
and `importTable` do that too: Risk Analysis's `import-public-data.ts` is about 30 lines.

`connectors` reads text tables, Excel, Access, JSON, GeoJSON, shapefiles, GeoPackage, KML, feeds, well logs and
seismic. There is no PDF reader yet: [#1055](https://github.com/ryemyster/ShaleYeah/issues/1055) builds one for
everyone.

## Where to look in the Geologist

| To do this | Read this |
| --- | --- |
| Connect the sources | `servers/geowiz/src/configuration.ts`, on the shared `openLocalBinding` |
| Write the work that a reviewer sees | `draft` in `servers/geowiz/src/geology-service.ts` |
| Say who the agent is and what always applies | `INSTRUCTION` in `agents/geologist/app/agent.py`. It is short, because procedures are skills |
| Offer the server's tools | `agents/geologist/app/geowiz_mcp.py` |
| Build the agent with its limits, events and context | `create_geologist_agent` in `agents/geologist/app/agent.py`. It calls the shared `build_agent` |
| Turn on keys, memory, attached tools and the service | `GEOLOGIST` in the same file. It is an `EmployeeRole`, and the shared `launch` starts it |
| Write a skill | `agents/geologist/app/skills/las-quality-review/SKILL.md` |
| Allow a policy for private records | `consequence` in `servers/geowiz/src/review-workflow.ts`, and `person_confirms_unless_policy` in the agent |
| Test all of it as installed packages | `servers/geowiz/scripts/check-extraction.mjs` |

Copy the shape, not the geology. If you are about to copy code that has nothing to do with the role, move it to
`sdk/employee` first and let both agents use it. The wiring of an agent is already there: use
[`build_agent`, `EmployeeRole`, `RoleRuntime` and `launch`](../sdk/employee/README.md#build-an-employee). An agent that
still has its own copy deletes it in its milestone.

## What stays the same for every agent

- **The server decides.** Permission, review and saving are checked where the action runs. A prompt, a tool
  argument or a model's answer never grants anything.
- **Nothing is made up.** A missing value is reported as missing, with the reason.
- **Five actions always need a person:** committing capital, binding bids, legal filings, publishing outside
  and deleting records ([ADR 0005](../contracts/docs/0005-owner-autonomy.md)).
- **Every number comes from a tool result,** never from the model. The model also never copies a draft to submit
  it: use `draft_submitter`, which sends the server's own ([#1076](https://github.com/ryemyster/ShaleYeah/issues/1076)).

## An agent is done when

- [ ] Its server has no code of its own for reading sources
- [ ] It runs as a service, survives a restart and works with a second model family
- [ ] Each shared piece is on, or its specification says why not
- [ ] Its evaluation has normal, unusual and must-refuse cases, and none got worse
- [ ] It passes end to end with installed packages
- [ ] A named expert has judged a real task
- [ ] Code that the shared pieces replaced is deleted
