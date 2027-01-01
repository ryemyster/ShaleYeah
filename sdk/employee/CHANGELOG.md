# Changelog — employee runtime

## [Unreleased]

- #1180: a packet that quotes nothing from a required instrument is the employee's part. The refusal said that only the operator can supply it.
- #1180: a refusal of fields that do not fit also says that the model wrote them, and can correct them and call again. A model stopped there, and only announced the next try.
- #1180: `with_quotes` in `evidence_tools` puts the quotes of one statement together. A model writes one flat entry for each quote. `chosen_name` in `role_tools` is public now.

- #1179: `chosen` in `role_tools` turns the things that a model chose into an argument. `["null"]` and "None" mean no choice, so the tool takes all of them. A model wrote `["null"]`, and then compared only one of two.

- #1178: the check of an answer knows the descriptions of the employee's own tools too. "Never commit capital or a bid", quoted from one of them in a refusal, was marked as an unsupported quote.

- #1177: the service marks an answer that only announces the next step ("I'll now submit both"). Nothing runs after an answer, so the person waited for nothing. It happened in 49 of 2,686 recorded answers of a small model, a third of them about a submission.
- #1177: a submission of an earlier turn that still waits for its review is known to the check. "It was submitted" was marked as a false claim.
- #1177: a skill that a model calls like a tool is answered with how to load it. "No tool with that name" made one model answer without a look at the data.
- #1177: the words "None" and "null" as the ID of a review, or as the submission to replace, count as none. In a rehearsal a submission was refused for it, and the model said that it had submitted.
- #1177: the note about an earlier submission comes only if the review refuses a submission. It also came when the draft named a wrong revision of the task, and pointed in the wrong direction.
- #1177: the check of an answer knows the employee's own rules. A refusal that quoted them was marked as an unsupported quote.

- #1176: the model no longer sees `requiredCapabilities` of its task, which it took for tools that it lacks, nor an address that only repeats the revision of a source. It used the address in place of the ID, and copied its 64 characters wrong.
- #1176: an invented value supports nothing later, wherever the answer repeats it. Before, only the first sentence with it was left out of what the employee knows.
- #1176: a list that a model writes as JSON text inside an object is read, and checked like any other. In a rehearsal a model was told eight times that `assumptions` has to be a list, and gave up.

- #1189: a draft that lacks a quote (`missing_observation`) says that the employee writes the quotes itself. In a rehearsal a model asked the operator for them.

- #1188: the note that goes with a question says that it comes from the service and not from the person, names the task, and goes with the first question too. In rehearsals a model answered to the note, or asked the person to confirm the ID of the task. Empty lists of a task are not shown to the model, because it read an empty list of decisions as "nobody has decided about the sources".

- #1188: a call that leaves out `task_id` or `task_revision` gets those of the conversation. In a rehearsal a model left out the revision three times, and then told the person that it is not known. A task that it does name is passed on as before, and the server refuses any other one. Tools that an owner attached are not changed.

- #1187: a draft whose fields stand beside the other arguments, and not inside their object, is put together before the tool runs. The answer of ADK did not help a small model: it sent the same call again, and told the person that it had submitted. Nothing is moved unless it is clear where it belongs, and every field is checked as before.

- #1187: a draft says that a submission needs no further permission if the person asked for one. The model no longer sees the `status` of its task, because it read `assigned` as "nobody has checked this yet". An unknown reference of a skill names the ones that there are. An empty `expected_head` is none.

- #1186: the result of every drafting tool begins with `submitted: false`, and says which tool submits (`whatNow`). In a rehearsal a model drafted a packet, stopped, and told the person that it had been submitted. A refused quote says how to get the exact words.

- #1186: a turn that stops for a review (`review-required`) has a `reply` in the words of the service: nothing was saved, and an approval in the chat does not count. Before, the person got only a code.

- #1183: a draft whose fields break a rule of the server's tool is answered with `invalid_arguments` and the field, so that the model can correct it. Before, it ended the turn, and the person got no answer.

- #1183: later turns get an earlier answer without the note of the service below it. With the note in there, a small model wrote such notes itself in 11 of 180 recorded answers. That is a finding now, `imitated-service`.

- #1183: a refused quotation says that the copied words are wrong, and not that a document is missing. A draft that is not complete names the questions and documents that it leaves out, and says what the employee can complete itself and what only the operator can supply. Recordings of a rehearsal keep the arguments of each call.

- #1192: a corrected submission no longer ends the conversation. An answer about a first draft depended on that draft, so every later question was `blocked` once a new one replaced it. It rests on the evidence of the draft now, and is still gone with that evidence. A `work_revision` that other work already has is `revision_in_use`, and the model is told to take a new one. The rehearsal of the Risk Analyst found both.

- #1192: the service checks each answer before a person reads it, and marks what no tool returned. `answerCheck` in `service.json` can hold such an answer back or switch the check off. A turn has the findings in `answerCheck`. The live steps show the answer only once it is checked. `EmployeeRole.answer_rules` names what a role may never claim.

- #1192: add `python -m shaleyeah_employee.rehearse`, which asks a role's questions through its real service, several times, and records and grades the answers.

- #1229: tests in which a model obeys an instruction in the result of an attached tool, or in an earlier turn. Nothing is saved. No behavior changes.

- #1227: a follow-up question goes to the model with a note to look the facts up again, because earlier turns are kept without their tool calls. In 18 recorded follow-ups a small model called a tool in 15, and in 4 without the note. The person's own words stay as they are in the conversation and its records.

- #1227: a document that a model asks for as a source is explained, and no longer looks as if the operator had left it out.

- #1227: the same tool call with the same arguments is made twice in a turn at most. A third one is answered with `repeated_call`, and the model is told to use the result that it has. A turn that uses up `maxRequests` ends with `request_limit`. Before, it was `model_failed`, as if the provider were at fault.

- #1221: a structured argument that a model wrote as JSON text may end with closing brackets too many. Everything else after the value is still refused, and the checks are the same. `get_review_status` without a submission says that nothing was submitted, and that this says nothing about the reviewer.

- #1221: add `evidence_tools`: `EvidenceTools`, the base of a role's tools on documents with sections, and the form of an answer with quoted words. An unknown field is refused and not dropped.

- #1197: add `RoleTools`, the base of a role's tools. `without_text_copy` moved there from `agent`.
  - A reply that a model broke off at its length limit fails with `reply_incomplete`. Before, all seven model families showed it as a complete answer.
  - The model gets the full record of a source once, in its context. In earlier tool results of the turn the source is named by ID and revision. The stored turn keeps the whole result.
  - A waiting review and a second submission say what to do next (`whatNow`).

- #1166: `read_argument` also reads an object that a model wrote as JSON text, as a small model did in a rehearsal. The checks are the same.

- #1166: the context of a submitted draft lists the skills that the model could read, and `observed()` names that context. Before, a review by reference showed no skill, and a scorecard could not find the version behind its decision.

- #886, #896: add `read_argument`, which reads a structured tool argument and tells the model which fields do not fit.

- #1081: add `draft_submitter`, `submit_draft` bound to one role. The Economist and the Reservoir Engineer had their own copies.

- #867: a scripted model can call several tools in one step, as real models do.

- #866: add `parse_candidate`, the strict JSON reader that two roles had copied. Roles that move to `submit_draft` no longer need it.

- #1080: the source event names every source of a tool result. Before, it named one of them. Add `agent.without_text_copy`, which role packages repeated.

- #1076: add `review.submit_draft`. A model names the work that it submits, and the backend's own draft goes to the reviewer. The Reservoir Engineer uses it.

- #862: add `person_confirms_unless_policy`, which decides if the chat pauses before a save. `RoleRuntime.record_review` accepts work that the owner's policy approved at submission; before, it stopped the turn.

- #997: add `OwnerServer` and `attachments` to `service.rehearsal`, a real attached MCP server for the tests of a role.

- #857: the service launcher reads `…_EVENT_CONFIG_FILE`, so that a tool server which requires correlated events can be used. Events of one task never record another one (`scope_mismatch`). With `EmployeeRole.source_tool`, the runtime gets the inputs that a task names from the role's server before a model is asked. Add `service.rehearsal` for the tests of a role's service.

- #856: `RoleRuntime` has `record_review` and `review_context`, and `EmployeeRuntime.after_tool` keeps every source of a result that names several. Role packages had copies of these. Add `scripted_models`, offline stand-ins for all seven model families for the tests of a role.

- #1054: add `agent` with `build_agent`, `EmployeeRole` and `RoleRuntime`, and `service.launcher` with `launch`. They hold the wiring that every role package repeated: limits, events, context, credentials, attached tools, memory and startup. Existing role packages keep working unchanged.

- #1061: use ADK 2.17.1, google-genai 2.34.0 and google-cloud-aiplatform 2.13.0, and libraries without known vulnerabilities. No interface changes.

- #1039: remove `Reference.as_dict`, which only a test used.

- #1021: a context policy can allow sources of up to 100 years old (`maxSourceAgeSeconds`). It was about three years.

- #831: `EmployeeReviewSupervisor.prepare` accepts work that the backend says an owner's policy approved. The scorecard command has `gate-work`, which answers for the version that made one work. The service shows `approver` and `waitsForPerson` for reviews.

- #826: add `learning`, with a reviewer command that proposes, approves and declines lessons and drafts skill edits. Memory holds approved lessons, and its export lists entries under `record`. A turn does not depend on the lessons it was given.

- #834: add `scorecards`, a private store and command for production records. The service writes `service/runs.jsonl`, and `EmployeeRuntime.observed` says which model, skills and contexts the last turn used.

- #823: add `memory` with `load_employee_memory` and a reviewer command (`remember`, `list`, `forget`, `export`, `purge`), and `ContextCatalog.use_memory`. Recalled work appears in the manifest's `sharedKnowledge`. New error codes: `memory_unavailable` and `audit_unavailable`. `put_shared` is unchanged and stays in one task.

- #820: add `skills` with `load_employee_skills`, which loads a role's Agent Skills from its installed package, and `lock` and `check` commands. Context manifests list loaded skills in `workingArtifactRefs` as `skill.<name>`, and context events carry them with the kind `profile`. `ContextCatalog.assemble` takes an optional `skills` argument.

- #1024: `model_conformance` fails when an OpenAI-compatible server answers with another model, reports `servedModels`, and gives each check an `errorCode`. The suite is now version 2, so earlier reports must be run again. New error code `capability_refused`.

- #996: add `tool_bindings.attach_tools`, which gives a finished role agent the owner's tools and the shared rules for using them.

- #995: add `tool_bindings` with `load_employee_tool_bindings`, a private file of attached MCP servers, and a command that shows a server's tools and digests. The runtime checks attached tools before each turn.

- #821: add `service`, a host that offers an employee over MCP and HTTP with the same rules, records and audit, and `EmployeeRuntime.converse`, which keeps each exchange as a task-scoped context record. `run` is unchanged. New optional dependency group `service`.

- #819: the credential resolver accepts an unencrypted private key, for the `source` purpose only, matching the TypeScript resolver.

- #816: add `model_profiles`, `model_adapters`, `model_conformance` and `model_qualification`. Seven provider families, profile 0.2.0, an endpoint and residency allowlist, private CA and client certificates, and a qualification gate in `read_private_config`. Remove the private ADK/genai token-counting code. `ModelProviderError` has a `code`, and model events report it (`model_unavailable` for provider failures, previously `model_failed`). An answer that Claude or an OpenAI-compatible server refuses is an explicit `model_refused` error.

- #815: add `credentials`: an owner-scoped resolver with file, Vault, OS keychain and Google identity adapters, rotation, fail-closed errors and fingerprint-only audit. `model_credential_resolver` and `bearer_credential` connect it to models and the MCP client. Model profiles accept `identity:` references.

- #757: bind exports to the captured task, raw checkpoint and record metadata;
  finish revision, integrity and deadline checks after the final awaited grant.
  Deny expired, replaced, deleted or corrupt checkpoint content, retain the
  permitted invalidated projection and preserve the existing source-call bounds.
  Add export/restore, final-callback and metadata-rebinding controls.

- #755: bound shared dependency traversal within explicit authorization phases,
  checking every record-to-source binding and current metadata/integrity again
  before delivery. Start fresh after content checks, token counting and at each
  separate delivery/write/export boundary. Reject corrupt transitive bodies and
  source revocation during a content guard; retain source identities and grants.

- #541: extract the verified scoped context, configured model/provider, metadata
  hooks and native session/runner adapters from the Geologist into an installable
  shared helper. Keep role factories and executing authority separate; preserve
  existing stored namespaces and interfaces through thin Geologist facades.

- #541: reject native factories that reintroduce old conversation contents or omit
  context selection, tool capture or sealed dispatch; direct independent role,
  credentials, restart, retention and configuration controls.
