# Talk to an employee

The service host lets people talk to an employee from a chat client or an application. The
employee runs on its own model, evidence and review rules. The client's model never replaces
them.

There are two ways in. Both use the same rules, records and audit:

| Entry | Use it for |
| --- | --- |
| MCP at `/mcp` | Any chat client that supports MCP protocol `2026-07-28` over HTTP |
| HTTP at `/v1` | In-house applications and scripts, with live progress |

Every employee whose milestone has started uses it. The others join in theirs: a role package
calls [`launch`](../README.md#build-an-employee) and needs no launcher of its own.

## What it does and does not do

- **Remembers the conversation.** Later messages can refer to earlier ones, within the task's
  context budget. The newest two exchanges are kept longest, and at most twelve are used.
- **Keeps running if you disconnect.** Ask for the turn again, or continue the event stream.
- **Survives a restart.** Finished turns are kept. A turn that was running is marked
  `interrupted` and is never run again by itself.
- **Cannot approve or save.** There is no such operation. Asking in chat, confirming in chat or
  adding an `approve` argument is refused. An enrolled reviewer decides in the review system.
- **Streams steps, not words.** You see each tool start and finish, then the answer. An answer
  is released only after it has been checked for secrets.

## Run it on your own machine

You need three private files, each owned by you with permissions `0600`. The Geologist has
[examples](../../../agents/geologist/examples).

1. **Create a token** for each person, with at least 32 characters:

   ```bash
   (umask 077; openssl rand -hex 32 > /absolute/private/jane-token)
   ```

2. **Write `service.json`.** Start with
   [the example](../../../agents/geologist/examples/service.json).

   | Setting | Meaning |
   | --- | --- |
   | `bind` | Address and port. Local tokens work only on `127.0.0.1` or `::1` |
   | `allowedHosts` | Exact `host:port` values that clients use. Others are refused |
   | `allowedOrigins` | Exact origins of web pages that are served from the same address as the service. Pages on other sites must call it through their own server. Leave empty if no web page uses it |
   | `stateDirectory` | Private folder for conversations and turn records. `service/runs.jsonl` in it says which model and skills each turn used, for [scorecards](../../../evaluations/docs/scorecards.md) |
   | `auditFile` | One line for each request. If it cannot be written, nothing runs |
   | `contextPolicyFile` | The employee's [context policy](../../../agents/geologist/docs/WORKING_CONTEXT.md#configure-selection-and-limits). Its `reservedTokens` must be at least the `maxOutputTokens` of the model |
   | `tasksFile` | The task list below |
   | `signIn` | People and their tokens, or an OAuth2 identity provider |

3. **Write `tasks.json`.** Start with
   [the example](../../../agents/geologist/examples/tasks.json). For each task, give the
   assignment, the people who may discuss it, an end date and the sources it may use. The file
   is read again for every request, so removing a person or setting `revoked` works at once.

4. **Start the employee.** For the Geologist, from `agents/geologist`:

   ```bash
   GEOLOGIST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   GEOLOGIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   GEOWIZ_MCP_URL=http://127.0.0.1:3001/mcp \
   GEOWIZ_MCP_ACCESS_TOKEN_FILE=/absolute/private/mcp-token \
   uv run --locked python -m app.service
   ```

   Set `…_EVENT_CONFIG_FILE` too if the tool server requires correlated events, as Curve-smith does. The file
   names one task, and a turn of another task is refused with `scope_mismatch`.

   If the assignment lists `inputs`, the employee gets them from its tool server before the first answer. An
   input that the server refuses ends the turn with `missing_input`.

5. **Ask something** with the reference client:

   ```bash
   uv run --locked python -m shaleyeah_employee.service.cli \
     --url http://127.0.0.1:8090 --token-file /absolute/private/jane-token \
     ask task-geology-1 "Which curves does the log contain?"
   ```

   `tasks`, `status TASK` and `reviews TASK` are the other commands.

To change an assignment, give it a new task ID. A changed revision is refused, because earlier
answers belong to the original assignment. A conversation also ends when the retention time in
the context policy passes (`expired`).

## Connect a chat client

Give the client the address `http://127.0.0.1:8090/mcp` and the header
`Authorization: Bearer <token>`. It finds these tools:

| Tool | What it does |
| --- | --- |
| `list_tasks` | The tasks that you may discuss |
| `send_message` | Ask about one task. Waits up to `waitSeconds` (25 by default, 50 at most) |
| `get_task` | One turn, or the recent turns of a task |
| `cancel_turn` | Stop a running turn |
| `list_reviews` | Review requests and their state |

If an answer takes longer than the wait, the tool returns `running` and a `turnId`, and the
client asks again with `get_task`. The MCP Tasks extension is not used, because the Python
library does not include it.

Clients differ in which MCP versions and sign-in methods they support, and older protocol
versions are refused. A generic MCP client is tested. No commercial chat client has been
qualified yet.

## Serve people on other machines

Use `"signIn": {"mode": "oauth", ...}` with your identity provider:

| Setting | Meaning |
| --- | --- |
| `issuer` | The provider's exact issuer URL |
| `resource` | This service's public address, for example `https://geologist.example/mcp`. Tokens must be made for exactly this |
| `jwksUrl` | Where the provider publishes its signing keys |
| `people` | The provider's subject for each enrolled person, and the ID that the task list uses |

A token must be signed with a public key algorithm, be unexpired, and have the scope
`employee:converse`. A person who is not listed is refused, even with a valid token. The
service tells clients where to sign in through OAuth protected-resource metadata.

Put a TLS proxy in front, because the service itself speaks plain HTTP. Set `allowedHosts` to
the public host name, and do not let clients reach the port directly. Hosted deployment is
qualified in #822.

## HTTP API

Send `Authorization: Bearer <token>` with every request.

| Request | Answer |
| --- | --- |
| `GET /v1/tasks` | Your tasks |
| `POST /v1/tasks/{task}/messages` | Body: `text`, optional `messageId` and `waitSeconds`. `202` while running |
| `GET /v1/tasks/{task}` | Recent turns |
| `GET /v1/tasks/{task}/turns/{turn}` | One turn |
| `GET /v1/tasks/{task}/turns/{turn}/events` | Live steps as server-sent events. `Last-Event-ID` continues |
| `POST /v1/tasks/{task}/turns/{turn}/cancel` | Stop a running turn |
| `GET /v1/tasks/{task}/reviews` | Review requests and their state |

Send the same `messageId` when you retry after a lost answer. You get the same turn, and the
model is not asked twice.

| Turn status | Meaning |
| --- | --- |
| `running` | Not finished |
| `completed` | `reply` has the answer |
| `review-required` | The employee proposed a protected action. Nothing was saved, and `reply` says so in the words of the service |
| `blocked` | The task's context is not usable. `code` says why, for example `context_limit` |
| `failed` | `code` says why, for example `turn_timeout` |
| `cancelled`, `interrupted` | Stopped by a person, or by a restart |

Two codes of `failed` are about the employee's own limits: `turn_timeout`, and `request_limit` if the model used up its
`maxRequests`. Ask for less at once, or raise the limit. A model that makes the same tool call a third time in one turn does not get it
made: it is told to use the result that it has.

An answer disappears from a turn if the right to its evidence is withdrawn or expires.

One task runs one turn at a time (`409 turn_in_progress`), and one service runs eight at once
(`429 service_busy`). A message has at most 16,000 characters, and a turn at most ten minutes.

## Check each answer

A model can give right values and add one of its own. So the service compares each answer with what the tools returned in the same
turn, before a person reads it. No model takes part, and it takes a few milliseconds. The rules are in
[answers](../../../evaluations/docs/answers.md#the-rules).

`answerCheck` in `service.json` says what happens to an answer with something unsupported:

| Value | A person sees |
| --- | --- |
| `mark` | The answer, and below it what nothing supports. This is the default |
| `hold` | The reason in place of the answer |
| `off` | The answer alone. Nothing is checked |

- A turn also has `answerCheck` with the `status` (`supported`, `unsupported` or `unchecked`) and the `findings`, for an application
  that shows them in its own way.
- An answer in JSON is for a program and gets no note, so that it stays readable. Read `answerCheck` beside it.
- The stored conversation keeps the answer as the model wrote it, and later turns get it without the note. An unsupported value does
  not become a fact by being repeated: it is marked again.
- Only the service writes such a note. If the employee begins a sentence with "Note of the service", the note below the answer says so.
- If the check itself fails, the answer is shown and called unchecked.
- With the check on, the live steps hold back the model's words until the answer is checked.
- The audit file says that the check found something, and by which rule. It holds none of the words.

**An answer that only announces a step.** A small model sometimes writes "I'll now submit both", and stops. Nothing runs after an answer.
The note below it says that the step was not taken, so that the person can ask again.

`supported` means that the check found nothing. It does not mean that the answer is right: a right number can stand in the wrong place. The
check approves nothing and replaces no review.

## Rehearse an employee

Before you trust a model with a role, ask it the role's questions through the real service, several times, and grade the answers:

```sh
python -m shaleyeah_employee.rehearse app.context_runtime tests/eval/questions.json --runs 3 --output /absolute/private/recordings.json
```

Run it in the role's package, with the settings of the service in the environment. It asks the model and the tool server that they name, so
it costs what those cost, and a question that asks to submit work submits it there. **Use a server with made-up or permitted
data.** Each run is a conversation of its own. The recording holds every question, the tool results, the bare answer, the time and size
of each step, and the model. It can hold private data: keep it private.

It needs no qualified model, because it comes before the qualification. It is never a qualification itself.

**On your own machine, with made-up data,** one command starts the role's tool server and does the rest. From the server's package:

```sh
node --import tsx ../../scripts/rehearse.mts risk --model YOUR_LOCAL_MODEL --runs 3 --output /absolute/private/recordings.json
```

It expects an OpenAI-compatible server such as Ollama at `http://127.0.0.1:11434/v1` (`--endpoint`), and a context of at least 24,000
tokens for the model. `--only ID` asks one question alone. With Ollama it takes the model out of memory at the end, and says at the start if
another one is loaded: two models at once are too much for a small machine.

## Test a role's service

`service.rehearsal.Rehearsal` writes the private files for one task and one person, and
[`scripted_models`](../README.md) stands in for the model. A role's tests then need only its questions and
answers.

## Build your own host

`EmployeeService` needs an `EmployeeHost` with five methods: `authorize`, `tasks`, `catalog`,
`open` and `reviews`. `LocalHost` is the private-file version. Replace it to use your own
identity, policy and storage services, and give `create_application` your `TokenVerifier`.
Every check must read the current policy, not a cached copy.
