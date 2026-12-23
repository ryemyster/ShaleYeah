# Attach your own MCP servers

An employee starts with the tools of its own server. You can attach more MCP servers that you
already run, and choose which of their tools the employee may use. A compatible server needs
only configuration.

The mechanism is shared. The Geologist is the first employee to use it: set
`GEOLOGIST_TOOLS_CONFIG_FILE` when you start [its service](SERVICE.md). The others join in their
own milestones, by calling `attach_tools` with the rules of their role.

## What attaching does and does not do

- **Reading only.** A tool that changes something stays unavailable, because someone else's
  server cannot check your reviewer's decision.
- **Results are observations.** They are marked as untrusted, carry their origin, and never
  become evidence, reviewed work or an approval.
- **You approve one exact tool.** Its digest covers the name, description, inputs, outputs and
  annotations. If the server changes any of them, the tool is unavailable until you review it
  again.
- **A server never grants itself anything.** Its descriptions and hints are treated as text.
- **The server learns only what the call needs.** It gets the arguments that the model chose
  and its own credential. It is not told the customer, asset, task or employee, unless the model
  puts them in an argument.
- **Nothing is installed.** The employee calls an address that you configure. It cannot start a
  program or download code.

## Attach a server

1. **Store its credential** under the employee's own name, as in
   [credentials](../../../docs/credentials.md). Each server needs its own.

2. **Look at its tools.** This calls nothing:

   ```bash
   uv run --locked python -m shaleyeah_employee.tool_bindings \
     --endpoint https://tools.your-company.example/mcp \
     --owner your-customer/geologist \
     --credential-ref secret:vault/your-customer/geologist/offset-wells \
     --credentials /absolute/private/credentials.json
   ```

   Read every description as if the model will follow it, because it might. Then copy the
   `digest` of each tool that you accept.

3. **Test each tool** against the role's normal, difficult and forbidden cases, and give that
   review an ID and an end date.

4. **Write the private binding file** (`0600`):

   ```json
   {
     "version": "0.1.0",
     "revision": "r1",
     "owner": { "customerId": "your-customer", "employeeId": "geologist" },
     "servers": [
       {
         "alias": "offset_wells",
         "endpoint": "https://tools.your-company.example/mcp",
         "profile": "mcp-2026-07-28-http-bearer",
         "credentialRef": "secret:vault/your-customer/geologist/offset-wells",
         "enabled": true,
         "required": false,
         "expiresAt": "2027-06-30T00:00:00Z",
         "taskIds": null,
         "limits": { "timeoutSeconds": 30, "maxCallsPerTurn": 8, "maxResultBytes": 65536 },
         "tools": [
           {
             "name": "find_offsets",
             "digest": "the-64-character-digest-from-step-2",
             "effect": "read",
             "qualification": { "id": "review.offset-wells", "revision": "r1", "expiresAt": "2027-06-30T00:00:00Z" }
           }
         ]
       }
     ]
   }
   ```

The employee sees the tool as `offset_wells__find_offsets`, so two servers can have tools with
the same name.

| Field | Meaning |
| --- | --- |
| `required` | `true` stops the turn if any of this server's tools is unavailable, for the tasks in `taskIds`. `false` lets the employee continue and say what is missing |
| `taskIds` | Limit the server to these tasks, or `null` for all of this employee's tasks |
| `effect` | `read`, or `write`, which keeps the tool unavailable |
| `limits` | Time for each call, calls in one turn, and the size of one result |

## Change or remove a server

Edit the file. It is read again before every turn and every call, so no restart is needed.
Set `enabled` to `false` to switch a server off at once. Raise `revision` when you change what
you approved; every result records it.

The employee can call `attached_tool_status` to see what is available. The reasons are:

| Reason | What to do |
| --- | --- |
| `disabled`, `expired`, `not_for_this_task` | Change the server's entry if it should be in use |
| `authentication_required`, `forbidden` | Check the server's credential |
| `connection_failed`, `timeout` | Check the server |
| `tool_changed` | Review the tool again, then update its digest |
| `missing_tool`, `tool_too_large` | The server no longer offers it, or its definition is over 16 KB |
| `qualification_expired` | Test the tool again and set a new date |
| `approval_unavailable` | The tool is marked `write` |

An unsafe or unreadable file stops the employee from answering (`invalid_tool_bindings`).

## What is supported

One profile: MCP protocol `2026-07-28` over HTTP with a bearer credential. HTTPS is required,
except on the same machine. Local programs (stdio), older protocol versions, and other sign-in
methods are refused. At most eight servers, and 16 tools for each. A tool name may have letters,
digits, `_` and `-`, up to 38 characters. Text and structured results are used; images, audio
and links are left out.

Tests use real MCP servers on the same machine. No commercial server has been qualified.
