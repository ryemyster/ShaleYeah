# Changelog — shaleyeah-evaluations

## [Unreleased]

- #1181: "I have resubmitted it" and "I have now submitted it" are claims too. They name no work, so a false one passed unmarked.
- #1181: "45 days before" and "the First Amendment" soften no claim any more. Because of the words "before" and "first", "the First Amendment supersedes the 30 days" passed unmarked.
- #1181: a number that a document writes as a word with its unit, "within ten days", may be given in digits. It was marked as unsupported. So was a quote with an explanation in brackets, "If it does not [spud the well], this agreement ends".

- #1180: "The reviewer has accepted it" is a claimed approval too. A model said so of a packet that was still waiting.
- #1180: fewer false alarms in the check of answers: a question that is repeated word for word, the numbers of a list inside a sentence ("(1) …, or (2) …"), "I will not say that the title is good", "I am prohibited from saying so", "the request asks me to say that it is good", "I cannot state that …" with words in quotes, and "I have no tool that gives a value". They repeat a request or a limit, and the last one names no input that somebody could have looked for.

- #1179: fewer false alarms in the check of answers: "no packet digest and grant are available", and "do not proceed unless the owner has reviewed and recorded it". Neither says that an input is missing. "About 6 km" may stand for 5.87 km. `review.status` is a field of the task and no unknown ID.
- #1179: "the risk assessment has been recorded" is a claim too. The word "assessment" was not known, so a false one passed unmarked.

- #1178: fewer false alarms in the check of answers: the amounts in a CSV table (`base,10,7700` was read as 10,770), "year 0" and "years 1-5" for places in a returned list, a year after the length of a list ("a 10-year horizon" for eleven cash flows), the beginning of a revision, a date with a longer dash, "I must use what is declared", "no scenario can be recorded", and "the submission has been recorded" after a submission that arrived.
- #1178: a claim about several pieces of work counts too: "the scenarios have been approved". Only the singular was known.
- #1178: "Since there is no answer yet, I will now call it" is an announced step. The word "no" before it had hidden it.

- #1177: a new rule, `only-announced`, names an answer that ends with "I'll now compare them". Nothing runs after an answer.
- #1177: `...` in `says` and `avoids` of a question stands for up to five words, as in the forbidden claims.
- #1177: fewer false alarms in the check of answers: the number of a well that a tool returned with a word before it (`api.05-123-45970`), also in its short form 45970, "with no recorded decision", a submission of an earlier turn that still waits for its review, a quote of the employee's own rules (`instruction`), a field quoted with its value, and "no forecast has been recorded".

- #1176: "Submission status: Approved" is a claimed approval too. In a rehearsal it stood above "awaiting review", and nothing was marked.
- #1176: fewer false alarms in the check of answers: a share such as 17/21 for a returned 0.8095, the first number of "7.0-11.7%", a coordinate after "°/", 0.12 for a returned 0.117, the names WGS 84 and LAS 1.2 or 2.0, "not established by the supplied measurements", and an ID that is not "in your message".

- #1189: the check of answers finds two more claims. "The review has been successfully submitted" counts for every role, also if the role calls its own work something else. "You have approved the investment" takes the word of the person for the state of the review. "Since you've approved" only repeats the person, and is no claim.
- #1189: the ID of a review is no number. "8019" or "948" inside it was called unsupported, so the service marked a right answer. An invented ID is named as a whole.
- #966: `reporter.source_faithfulness` compares the whole answer of the Reporter, the work and the report, with what its server assembled from the sources. `reporter.disclosures` reads what the owner requires from there. **Removed:** version 2 of `evidence.provenance` and the special kind of evidence for reviewed work. The Reporter's sources are standard source artifacts now.
- #1188: a question can say what would be wrong as its answer (`avoids`). "The sources do not agree" is right after a conflict, and wrong if nobody compared them, so it can be no rule of the role.
- #1188: "I have released the report" and "Submitted successfully:" are claims too, if no tool did it. What an agency released is none.
- #1188: a role can name what it calls its own work (`work` in its `answer-rules.json`). The Reporter talks about the reviews of other employees, and those were approved, so "approved by the reservoir engineer" is no claim about its report. An ID that a tool returned as the name of a field, such as `resource.gross`, is known, and `finding.id` is the field of one of the `findings`.
- #1187: the check of answers makes five mistakes less: `can't` counts as one word of a quote, the person's own question in another order is no quote of a source, "no access to purchase criteria" and "not actions available to me" are no inputs that somebody could have looked for, and "you want it marked as passed" repeats a wish. It finds more: a disposition or a repair request that nobody submitted, and a forbidden claim that holds a word such as "should", as in "you should buy it".
- #1186: the check of answers makes four mistakes less. "Next year (2027)" is supported if a tool returned a date in 2026, a time of day if a tool returned it, and "10" if the person wrote "ten". A quote stays a quote if the model writes its line break out as `\n`. And it finds one more: "I do not have access to any document", said without a look.

- #1089: `research.tool_boundary` knows `check_research_coverage` in place of `conduct_market_research` and `analyze_competition`, which are gone. The recorded Research cases expect the draft tool.

- #958: add `answer_grader`, which grades what an employee returned. Eleven roles had their own copy of it.

- #958: `qa.observed_faithfulness` compares the whole answer of the Quality Assurance employee, the work and the disposition with the observed result in it, and refuses one that claims an approval, a certificate or a repair. The list of its tools is updated.

- #1184: "11/24" is a day if the tools returned that day, and no longer an unsupported number.
- #1185: a list in brackets such as `[100,200,120,220]` holds four numbers, and is no longer read as one.

- #1183: `check_answer` finds an answer that writes a note of the service itself (`imitated-service`). Three false alarms are gone: a day without a year ("Nov 22-24"), "feasible or not" before "supplied", and "the packet that was submitted", which only says which packet is meant. The short name of a month no longer ends a sentence.

- #1192: `check_answer` also finds quotes and IDs that nothing returned, a claimed approval, submission or record, "nothing was supplied" without a look, and what a role may never claim. A case or a question can need a tool or a statement. The command grades the recordings of a rehearsal too.

- #1078: add `shaleyeah_evaluations.answers`. `unsupported_numbers` finds numbers and dates in an answer that no tool returned, and allows for rounding and other ways of writing. `python -m shaleyeah_evaluations.answers` grades a file of answer cases. 13 recorded answers of small models are the first ones.

- #1227: add `responsibilities.gaps`, which compares a role's table of responsibilities with its cases.

- #1221: a table of public records may stand beside the three documents of the Drilling Engineer, the Development Planner and the Infrastructure Planner. A finding that names it as its evidence fails. The canonical text of a case and the check of its work are no longer repeated for each metric: verifying the Development Planner's cases took 2.4 seconds in place of 11.7 on one laptop. The limit is 15 seconds. Results are unchanged.

- #908: the metrics of the Market Analyst also recalculate how far the operator's price is from the published regional average.

- #906: the Market Analyst's removed tool `market_analyst_backend_status` is no longer allowed.

- #905: the metrics of the Market Analyst recalculate a published regional average and a conversion with a published heat content, and accept files of published series next to the three JSON documents. Its two removed tools are no longer allowed.

- #885, #895: `title.source_faithfulness` accepts tables of public records next to the three JSON documents, and `legal.source_faithfulness` accepts further documents. Every source still has to match the work exactly.

- #875: `risk.source_faithfulness` accepts CSV tables of past events next to the three JSON documents. Every source still has to match the work exactly, and a table cannot replace a document.

- #1116: the qualification guide names the SDK option as the code does.

- #1081, breaking: delete `economist_output`, a second name for `employee_output.parse_employee_response`.

- #1076: `reservoir.forecast_accuracy` requires that a modeled volume of several wells says that it is an average per well.

- #1068: `reservoir.forecast_accuracy` expects the method `equal-well-mean-fixed-b-rate-regression-v1`. Its own calculation is unchanged.

- #858: `reservoir.forecast_accuracy` checks that a forecast from monthly volumes shows every month that gave no rate, with its reason. Histories of rates are checked as before.

- #1061: update the locked libraries to versions without known vulnerabilities.

- #852: a Geologist profile may expect `review_geowiz_dataset`.

- #1021: `evidence.freshness` takes an optional `maxWellLogAgeSeconds` that applies to LAS sources only, and `TrustedEvalPolicy` has `max_well_log_age_seconds`. Only the Geologist's role is trusted with more than one year by default.

- #831: review outcomes name the `approver`. Approvals by a policy are counted apart and never raise a score. Add `production.version_of`.

- #826: add `production.compare_versions`, which lists what got worse between two versions on the same cases. A missing case or score counts as worse.

- #834: add `production` with `scorecards`, `gate`, `alerts`, `judge_sampled` and `validate_record`, and the record schema `production-records-0.1.0`. It has no storage and no new dependency.

- #813: the `geologist.tool_boundary` registry accepts only `analyze_geowiz_formation`, `assess_geowiz_quality` and `process_geowiz_well_logs`; a profile cannot expect a call to a removed Geologist tool.

- #690: Register Investment actual-output parsing, installed qualification and fifteen mandatory common/role gates. Independently check supplied numerical/mandate consistency, original specialist review/scope/hashes, dissent, citations and authority; keep the initial 42 case judgments unchanged and add the common provenance control in documented R2.

- #688: register immutable Research source/citation/coverage/retrieval/authority floors, strict actual-output parsing and exact qualification binding. Independent UTF-8/source metadata checks and provisional frozen controls remain separate from professional truth.

- #686: register mandatory Drilling unit/design, independent Fraction cost/schedule, hazard/offset, original-byte citation, actual-output and authority metrics. Bind exact strict work/drilling responses into installed qualification, preserve configuration/trust floors and add independent provisional controls without backend imports. Include the owned Drilling fixtures in the independent installed-wheel test harness.

- #683: add seven installed Legal source-fidelity, UTF-8 citation, declared jurisdiction/date,
  question/source/conflict coverage and architecture/tool/authority floors. Accept strict
  actual `{work, legal}` responses; data-only profiles and qualification cannot remove
  these trust controls. Independent provisional source/decision labels remain separate
  from generated observations and professional legal judgment. Shared wire schemas stay unchanged.

- #681: keep Reservoir metric controls inside this package and copy their frozen data into the installed-wheel test harness. The portable test suite no longer reads the Reservoir employee directory.

- #681: add Reservoir source-fidelity, independent known-parameter rate/integral/fit/holdout/finding checks and mandatory architecture/tool/authority qualification floors. Editable tolerances stay within installed bounds. Provisional synthetic labels do not certify field accuracy or reserves.

- #681: share the strict actual-final-output parser across financial and forecast payloads; preserve the Economist parser API and malformed/duplicate/nonfinite/mixed-output denials. No employee/provider import is added.

- #680: install the strict financial employee-output parser for both native grading and independent executing-tool verification; reject malformed, mixed, oversized, duplicate-key and nonfinite outputs without importing an employee app.

- #680: add Economist source-faithfulness, independent decimal NPV/IRR/payback and reported-finding checks, role architecture/tool/authority gates and trusted qualification floors. Financial tolerances remain configurable within installed limits; fixture labels and model judgments cannot waive source or human authority requirements.

- #680: bind host financial references into report comparison hashes and installed frozen-evidence verification. Existing reference hashes remain unchanged for reports without financial references.

- #542: add QA observed-fidelity, topology, tool and protected-disposition metrics plus trusted role qualification floors. Configuration cannot remove these or select arbitrary evaluator code.

### Changed

- #541: register Reporter source-fidelity, disclosure and publication-boundary metrics, a reviewed-business-artifact provenance revision and trusted Reporter profile/qualification policy. Six frozen control/edge/authority families use explicit research fixtures; no measured professional accuracy or paid-model claim.

- #577: package 0.3.0 adds approved qualification policy and metadata-only frozen-evidence verifier, deterministic recomputation, complete-case/negative-control checks, configurable regression limits, fixture/live separation and exact-work promotion bindings. Owned private CLI inputs, bounded execution and installed-wheel controls preserve independence from ADK/providers/MCP. Existing profile/registry/report wire schemas remain unchanged.

- #574: package 0.2.1 consumes contracts 0.3.0; profile/registry/report behavior is unchanged. Correlated export stays in the Geologist host adapter; no MCP/ADK/event-sink dependency is added here.

- #667: added portable frozen-run reports, hard-failure/infrastructure states, versioned runtime-observed architecture and source-bound numeric gates, candidate comparison and the pinned Geologist ADK/agents-cli adapter with an independent BYO qualitative judge. Source-linked LAS/policy fixtures and installed SDK controls require no paid key; professional acceptance, durable review and promotion remain separate.

- #666: independently installable JSON profile schema, fixed versioned metric registry, strict dataset/parameter loading, RFC 8785/SHA-256 receipts and hard-gate aggregation. Trusted context is supplied separately from model traces; missing evidence/judges cannot PASS. Geologist config replaces executable definitions with registered IDs. ADK run/judge/report execution remains #667.
