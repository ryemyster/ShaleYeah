# How It Works — Geologist ADK Agent

The Geologist agent is the reasoning layer for geological diligence. It decides which Geowiz tool to use, calls that tool through MCP, and explains the result.

## Plain Language Flow

1. You ask a geology question or request processing for a file.
2. The agent loads the skill for that kind of task, if one covers it.
3. It chooses a matching Geowiz tool.
4. `app/geowiz_mcp.py` sends the request to the configured Geowiz MCP server.
5. The agent receives the tool result and responds.
6. If the agent wants to save a finding, a human must review it first.

## The Two Pieces

| Piece | What it does |
|-------|--------------|
| Geologist agent | ADK/Python reasoning, tool choice, instructions, and eval behavior |
| Geowiz server | TypeScript MCP backend that measures approved LAS well logs, describes other approved files, and saves human-approved findings |

This split is intentional. Agents are ADK/Python. Servers may remain TypeScript/pnpm.

## Skills

The instruction says who the Geologist is and what always applies: measurements come only from
tool results, only LAS logs are analyzed, other files are described but never interpreted, and
only the enrolled reviewer can approve. The steps for
each kind of task are in skills, and only the one that a task needs is read.

| Skill | Used for |
| --- | --- |
| [las-quality-review](../app/skills/las-quality-review/SKILL.md) | Coverage, missing samples, units and depth range of a well log |
| [formation-analysis](../app/skills/formation-analysis/SKILL.md) | Measurements for a named formation, and what the log cannot establish |
| [dataset-review](../app/skills/dataset-review/SKILL.md) | What a map, table, database, feed, DLIS or WITSML log, or SEG-Y file holds, and what is missing |
| [review-preparation](../app/skills/review-preparation/SKILL.md) | Preparing, following and finishing a human review |

To change one, edit the text, raise its version and run
`uv run python -m shaleyeah_employee.skills lock app/skills`. The Geologist does not start if a
skill differs from its lock. See the [skills guide](../../../sdk/employee/docs/SKILLS.md).

## Safety Boundary

`save_geowiz_finding` is registered with ADK confirmation. That keeps durable memory writes behind a human approval step while read-only geology tools can run without write approval.

## Configuration

`GEOWIZ_MCP_URL` points the agent at the backend. The default is `http://127.0.0.1:3001/mcp`.

`GEOLOGIST_MODEL_CONFIG_FILE` names the private, validated model profile.
See [provider configuration](../../../docs/model-providers.md) for supported models, limits and judge separation.
