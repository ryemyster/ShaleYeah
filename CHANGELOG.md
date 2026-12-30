# Changelog

This log separates changes awaiting a merge to `main` from changes already in
`main`. Detailed implementation history remains in the linked issues, pull
requests and [previous full changelog](https://github.com/ryemyster/ShaleYeah/blob/07d0efc5a97c1e0f1e126c974bac5a3a3e4ed7ac/CHANGELOG.md).

## [Unreleased]

- **The Reporter is measured on what it says (#1188):** ten questions with a small model gave 24 right answers of 50 before, twice, and 36 and 35 at the end. `agents/reporter-agent/docs/EVALUATIONS.md` lists every failure, also what did not get better. An answer that claims a release or a submission without a tool gets a note, for every employee.

- **A page about accessibility (#1232):** `ACCESSIBILITY.md` says what works with text and keyboard, which barriers are known, and how to report one, with a short form for it. It claims no conformance: as far as we know, nobody who uses assistive technology has tested the project yet. `pnpm test:ci` checks that images have a text, links say where they lead, and headings skip no level. Two links that said "here" and "More" have a real name now.

- **The Reporter is a full employee, as the last of the fourteen (#1244, with #964 to #972, #1008, #1091 and #1128):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. The reviewer of any other employee can share approved work with it, with the new command `share`. The server writes every value from these files, and the employee writes only the summary: a number that no source has is refused. **Breaking:** the private settings of `servers/reporter` have version 0.2.0, `draft_report` takes a summary and highlights, and the note of a second model (`synthesize_report`) is gone.
- **The Quality Assurance employee is measured on what it says (#1187):** ten questions through the real service with a small model, two series before and four after, each question five times. 33 and 25 of 50 answers had no finding before, and 38, 40, 43 and 45 after. A comparison now returns the difference, the well and the source without a value, and a row that nobody could check is no defect. Corrections in shared code reach every employee: a draft says how to submit it, fields beside their object are put into it, and the model no longer sees a task status that it read as the state of the work. Submitting works more often, and is still not reliable.

- **The Research Analyst is measured on what it says (#1186):** ten questions through the real service with a small model, two series before and four after, each question five times. 40 and 38 of 50 answers had no finding before, and 46, 43, 43 and 41 after. `agents/research-analyst/docs/EVALUATIONS.md` lists every failure, also those that remain. What went wrong was corrected in the tool results. Three of the corrections are in shared code and reach every employee: a draft says first that nothing was submitted, a quote may have other white space than the source, and a person who approves in the chat gets an answer in words. Submitting at the end of a long conversation did not get better.

- **The Quality Assurance employee is a full employee (#1243, with #954 to #962, #1007, #1090 and #1127):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It checks CSV tables too, can compare an own list of wells with the one that BSEE publishes, and names each defect with its row, its column and both values. A failed rule stays failed, whatever is decided. **Breaking:** the private settings of `servers/qa-server` have version 0.2.0, the settings of the employee start with `QUALITY_ASSURANCE_`, `run_quality_tests` takes only the task, and the note of a second model (`triage_quality_result`) is gone.

- **The Research Analyst is a full employee (#1240, with #944 to #952, #1006, #1089 and #1126):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It quotes documents with publisher and date, says what they do not cover, and never says that sources agree. Rules and notices of the Federal Register can be fetched live as documents. **Breaking:** the private settings of `servers/research` have version 0.2.0, a draft takes quoted words only, `check_research_coverage` replaces `conduct_market_research` and `analyze_competition`, and the separate web page collector is gone.

- The check of two separate containers takes the evaluation case from what the employee returned. It expected the same name for every role, and Research has its own (#1240).

- **The Investment Chair is a full employee (#1241, with #974 to #982, #1009, #1092 and #1129):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It keeps every dissent, and never calls a bid ceiling a value. **Breaking:** the private settings of `servers/decision` have version 0.2.0, and a draft takes quoted words only.

- **A rehearsal frees the memory (#1185):** `scripts/rehearse.mts` takes its model out of Ollama at the end, also when it is stopped, and says at the start if another model is loaded.

- **The Development Planner is measured on what it says (#1184):** ten questions, asked three times through the real service with a small model, before and after. `agents/development-planner/docs/EVALUATIONS.md` lists every failure, also those that remain.
- **The Infrastructure Planner is measured on what it says (#1185):** ten questions, asked three times through the real service with a small model, before and after. `agents/infrastructure-planner/docs/EVALUATIONS.md` lists every failure, also those that remain.

- **The Drilling Engineer is measured on what it says (#1183):** ten questions, asked three times through the real service with a small model, before and after. `agents/drilling-engineer/docs/EVALUATIONS.md` lists every failure, also those that remain.

- **A wrong draft no longer ends the conversation (#1183):** in every finished employee, the model is told which field, question, document or section was wrong, and can correct it. Only the service can write the note about unsupported statements: an employee that writes one itself is marked.

- **Unsupported answers are marked before you read them (#1192):** the service of each finished employee compares an answer with what its tools returned. A made-up number, date, quote or ID, a claimed approval, and "nothing was supplied" without a look get a note below the answer. Your setting `answerCheck` can hold such answers back instead. The check asks no model, takes a few milliseconds, and replaces no review.

- **You can submit corrected work and go on talking (#1192):** in every finished employee, a second submission blocked all further questions of the task. A rehearsal found it.

- **Rehearse an employee with one command (#1192):** it asks the role's questions through the real service several times, and says how often each one was answered right. The Risk Analyst is the first role with questions and rules.

- **Made-up numbers in an answer are found (#1078):** a check compares every number and date that an employee says with what its tools returned, without asking a model. In 46 recorded answers it finds all 5 with invented values, and raises no false alarm on the others. It grades recordings so far. The service uses it with #1192.

- **Follow-up questions are looked up again (#1227):** in rehearsals, small models answered most of them from their own earlier answers, and made up part of it. The service now tells the model that the results behind those answers are not shown. In 18 recorded follow-ups it then called a tool in 15, and in 4 before. This helps all finished employees. It does not check the answer itself: that is #1192 and #1078.

- **Repeated work ends with a reason (#1227):** the same tool call is made twice in a turn at most, and a used-up limit is reported as a limit and not as a broken model. The Development Planner gives calendar dates beside the number of days. The Drilling Engineer, the Development Planner and the Infrastructure Planner list each responsibility with its evaluation cases, or say why there is none.

- **The Infrastructure Planner is a full employee (#1223, with #934 to #942, #1005, #1088 and #1125):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It keeps rated and available capacity apart, and never says that a route is clear. **Breaking:** the private settings of `servers/infrastructure` have version 0.2.0, and a draft takes quoted words only.

- **The Development Planner is a full employee (#1222, with #924 to #932, #1004, #1087 and #1124):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It shows options that do not fit, and calls no plan the best one. **Breaking:** the private settings of `servers/development` have version 0.2.0, and a draft takes quoted words only.

- **The Drilling Engineer is a full employee (#1221, with #914 to #922, #1003, #1086 and #1123):** it runs as its own service that you can chat with, on any qualified model, with keys from a secret manager. It has skills, memory, scorecards, lessons from corrections, your own read-only tools and optional approval policies. The memory and the policies are off by default. It says what is not known, such as the cost of a well next to the total of the quotes. **Breaking:** the private settings of `servers/drilling` have version 0.2.0, and a draft takes quoted words only.

- **Published offshore wells, plans and pipelines (#915, #925, #935):** one command for each role fetches a table of BSEE, the federal agency for offshore safety, checks it and shows it beside the operator's documents. It changes no value.

- **Documents with quotes are read by one shared part (#1221):** the servers of the Drilling Engineer, the Development Planner and the Infrastructure Planner had the same code three times. The evaluation of a role is also faster, because it no longer checks the same work again for each metric: about 2.4 seconds in place of 11.7 for the Development Planner's cases on one laptop.

- **A new library version at npm no longer breaks the CI (#1219):** the isolation checks install every library, also the indirect ones, in exactly the version of our lock file. Before, npm chose the newest one, and a library that was published during a run made eleven jobs fail.

- **CI results arrive sooner (#1210):** the end-to-end run of an agent has its own job beside the quick checks, and the independent parts of its isolation check run at the same time. The server tests no longer run in the clean source copy. The tests of an installed employee now really use the installed package: before, a file missing from it stayed unnoticed there.

- **One shared CI job for the agents (#1052):** eleven copies are gone. An agent is one row in `scripts/ci-agents.json`, and changing that row checks only this agent. Files that a full run already tested are not tested again under a new commit. CodeQL runs on version 4, because version 3 is deprecated and the old copy had a security problem.

- **CI prepares its tools faster and cannot hang (#1214):** uv no longer reads every file in `node_modules`, and no longer fills the repository's cache with copies that nobody can use. CodeQL no longer installs packages that it does not read. Every job has a time limit. A release starts once, from its tag, and no longer repeats the suites that its role jobs ran. `docs/ci.md` shows where the time goes and how much memory each step needs.

- **Documents of the Market Analyst match its code (#1122):** the role's pages and the shared ones describe its service, skills, published prices, memory and policies.

- **Market Analyst cleaned up (#1085):** its own copies of the package, container and evaluation scripts are gone, with a second copy of a source record and settings that did nothing. A checklist for the first real use is written.

- **Approval policies for the Market Analyst (#912):** the owner can let routine private packets be recorded without a person, with limits, a daily maximum, a stop switch and an undo. Off by default. A price deck, a trade, a contract and a bid always need a person.

- **The Market Analyst learns from corrections (#911):** the same correction on two tasks becomes a proposed lesson. The commercial owner approves, changes or withdraws it. A lesson never gives authority and never holds a price.

- **Scorecards for the Market Analyst (#910):** approvals, rework, review time and cost of real decisions, for each model and skill version. There is no baseline before the first 20 decisions.

- **The Market Analyst remembers (#909):** packets that the commercial owner approved and kept can help in later tasks of the same asset. They disappear when the right to a source ends or the owner forgets them. It is off until you set it up.

- **The Market Analyst answers in plain language (#908):** its procedures are skills that load when a question needs one. It keeps a benchmark, a published average and your own price apart, and never predicts one.

- **Your own tools for the Market Analyst (#1002):** attach an MCP server that you already run, such as your sales contracts. Its tools can only read, and never supply a price or a scenario.

- **Talk to the Market Analyst (#907):** it runs as its own service for chat clients and applications, keeps the conversation across a restart and shows review requests. It cannot approve or save.

- **Market Analyst on your own model (#906):** it runs on any qualified model of seven families, with keys from a secret manager. It writes a title, a summary and limitations; the `market` server calculates every price. **Breaking for other clients of Market:** two review tools have the names that all servers use, and a draft takes words only.

- **The Market Analyst reads published prices (#905):** a command imports EIA's benchmark prices, what producers of a state were paid on average, and heat contents for gas. **Breaking:** `analyze_market_conditions` and `competitive_analysis` are gone, and with them the last key that was read from the environment (`EIA_API_KEY`).

- **The Market Analyst starts its milestone (#904):** Market reads the sources of a task through the shared connector runtime, like the finished servers, and is tested end to end with every change. **Breaking for operators of Market:** the private binding has version `0.2.0`.

- **The agent guide has every step (#1195):** quality, clean-up and documents come between the approval policies and the trial.

- **The six finished agents share one structure (#1197):** the Geologist, Reservoir Engineer, Economist, Risk Analyst, Title Analyst and Legal Analyst, with their servers, read sources, take work to review, start and offer tools with the same shared code. About 2,500 lines of copies are gone. The Title Analyst has a container now, like the others. **Breaking for operators of Geowiz, Curve-smith and Econobot:** a review policy has to name all three checks in `requiredGates`.

- **A reply that a model broke off is no longer shown as an answer (#1197):** a reply that reached its length limit looked complete, on every model. The turn now fails with `reply_incomplete`.

- **The Geologist catches up with the later agents (#1166):** it submits a finding in its own words, and Geowiz writes the evidence, the measurements and the gaps. Before, the model had to copy a whole packet, including evaluation results. Geowiz now has one private configuration file instead of three. A log that is complete enough can pass a quality check; an accuracy limit that no log could meet had failed every one. The container starts the service. **Breaking for operators of Geowiz:** see [how to move your configuration](servers/geowiz/docs/DATA_SOURCES.md#prepare-the-operator-configuration).

- **Scorecards find the version behind a decision (#1166):** when an agent submitted its server's own draft, the review did not name the skill that was used, and its decision could not be matched to a model and skill version. This affected every agent that submits by reference.

- **Documents of the Legal Analyst match its code (#1121):** the role's pages and the shared ones describe its service, skills, regulations, memory and policies. The release plan has a section for milestone 13.

- **Legal Analyst cleaned up (#1084):** unused exports, a second copy of a source record and a script that measured nothing are gone. A checklist for the first real use is written.

- **Documents of the Title Analyst match its code (#1120):** the role's pages and the shared ones describe its service, skills, published owners, memory and policies. The release plan has a section for milestone 12.

- **Approval policies for legal memos (#902):** the owner can let a policy approve routine private memos of the Legal Analyst, with a daily maximum and a stop switch. It is off by default. A memo that asks the reviewer something always waits for a person. Legal clearance, signing, filing, waiving, settling and approving a contract always stay with people.

- **The Legal Analyst learns from corrections (#901):** the same correction on two tasks becomes a proposed lesson, in the reviewer's own words. It counts only after the legal reviewer approves it, and it can never give authority.

- **Scorecards for the Legal Analyst (#900):** approvals, rework, review time and cost of real decisions, for each model and skill version. There is no baseline before the first 20 decisions.

- **Title Analyst cleaned up (#1083):** unused exports, a second copy of a source record and a script that measured nothing are gone. A checklist for the first real use is written.

- **Approval policies for title packets (#892):** the owner can let a policy approve routine private packets of the Title Analyst, with a daily maximum and a stop switch. It is off by default. A packet that asks the reviewer something always waits for a person. Clearing a title, a legal opinion, filing, transferring and accepting a lease always stay with people.

- **The Title Analyst learns from corrections (#891):** the same correction on two tasks becomes a proposed lesson, in the reviewer's own words. It counts only after the title reviewer approves it, and it can never give authority.

- **Scorecards for the Title Analyst (#890):** approvals, rework, review time and cost of real decisions, for each model and skill version. There is no baseline before the first 20 decisions.

- **The Legal Analyst remembers (#899):** memos that the legal reviewer approved and kept can help in later tasks of the same asset. They disappear when the right to a source ends or the reviewer forgets them. It is off until you set it up.

- **The Title Analyst remembers (#889):** packets that the title reviewer approved and kept can help in later tasks of the same asset. They disappear when the right to a source ends or the reviewer forgets them. It is off until you set it up.

- **The Legal Analyst answers in plain language (#898):** its procedures are skills that load when a question needs one. It quotes exact words, and never answers from what a model remembers of the law.

- **Your own tools for the Legal Analyst (#1001):** attach an MCP server that you already run, such as your list of matters. Its tools can only read, and never supply a source to cite or an effective date.

- **Talk to the Legal Analyst (#897):** it runs as its own service for chat clients and applications, keeps the conversation across a restart and shows review requests. It cannot approve or save.

- **The Title Analyst answers in plain language (#888):** its procedures are skills that load when a question needs one. Shares stay exact fractions, and a public record never becomes one.

- **Your own tools for the Title Analyst (#1000):** attach an MCP server that you already run, such as a recording index. Its tools can only read, and never supply an instrument, a share or a party.

- **Legal Analyst on your own model (#896):** it runs on any qualified model of seven families, with keys from a secret manager. It writes statements and quoted words; the `legal` server finds each quote and computes everything else.

- **Talk to the Title Analyst (#887):** it runs as its own service for chat clients and applications, keeps the conversation across a restart and shows review requests. It cannot approve or save.

- **Title Analyst on your own model (#886):** it runs on any qualified model of seven families, with keys from a secret manager. It writes statements and quoted words; the `title` server finds each quote and computes everything else.

- **Federal regulations for the Legal Analyst (#895):** a command fetches sections of the Code of Federal Regulations live, word for word from the official edition, with the dates on which they changed. A section supports a requirement only after somebody has checked that it applies.

- **Public ownership records for the Title Analyst (#885):** a command fetches an agency's list of owners live, for example of an offshore lease from the Bureau of Ocean Energy Management. It is shown next to the instruments, and never changes a share or clears a title.

- **Two issues at once (#1149):** two issues, each with its own worktree and pull request, can be in progress together. `pnpm sdlc sync` brings the second one up to date after the first one merges, and CI tests it again.

- **Legal Analyst reads sources the shared way (#894):** the `legal` server has no source reading of its own left, and changes to this role are now also tested end to end.

- **Title Analyst reads sources the shared way (#884):** the `title` server has no source reading of its own left, and changes to this role are now also tested end to end.

- **Documents of the Risk Analyst match its code (#1119):** the role's pages and the shared ones describe its service, skills, past events, memory and policies. The release plan has a section for milestone 11.

- **Risk Analyst cleaned up (#1082):** unused exports, a second copy of a source record and a script that measured nothing are gone. A checklist for the first real use is written.

- **Approval policies for risk appraisals (#882):** the owner can let a policy approve routine private appraisals of the Risk Analyst, with limits, a daily maximum and a stop switch. It is off by default. Accepting a risk and changing the risk policy always stay with people.

- **The Risk Analyst learns from corrections (#881):** the same correction on two tasks becomes a proposed lesson, in the reviewer's own words. It counts only after the risk owner approves it, and it can never give authority.

- **Scorecards for the Risk Analyst (#880):** approvals, rework, review time and cost of real decisions, for each model and skill version. Too few decisions never count as a pass.

- **The Risk Analyst remembers (#879):** appraisals that the risk owner approved and kept can help in later tasks of the same asset. They disappear when the right to a source ends or the owner forgets them. It is off until you set it up.

- **The Risk Analyst answers in plain language (#878):** its procedures are skills that load when a question needs one. A comparison holds the differences, so that a model does not calculate them.

- **Your own tools for the Risk Analyst (#999):** attach an MCP server that you already run, such as an incident log. Its tools can only read, and never supply a probability, loss or limit.

- **Talk to the Risk Analyst (#877):** it runs as its own service for chat clients and applications, keeps the conversation across a restart and shows review requests. It cannot approve or save.

- **Risk Analyst on your own model (#876):** it runs on any qualified model of seven families, with keys from a secret manager, and submits its work by naming it instead of copying it.

- **Real past events for the Risk Analyst (#875):** a command fetches a published table live, for example the earthquakes near an asset from the US Geological Survey. A risk can name it as evidence. It never becomes a probability.

- **Risk Analyst reads sources the shared way (#874):** `risk-analysis` has no source reading of its own left, and changes to this role are now also tested end to end. Three servers open their private configuration with one shared function.

- **Econobot's architecture page is complete (#1118):** it describes the files that came with published prices and royalties.

- **Curve-smith's architecture page is complete (#1117):** it describes the files that came with published production.

- **Documents match the code again (#1116):** the README, the pages about shared code and those of the Geologist and Geowiz no longer describe removed code, old versions or finished work as open.

- **Economist cleaned up (#1081):** a tool that did nothing, unused exports, a second copy of each source record and notes from October are gone.

- **Approval policies for scenarios (#872):** the owner can let a policy approve routine private scenarios of the Economist, with limits, a daily maximum and a stop switch. It is off by default. Capital, offers and bids always stay with people.

- **The Economist learns from corrections (#871):** the same correction on two tasks becomes a proposed lesson. It counts only after your reviewer approves it, and it can never give authority.

- **Measure the Economist over time (#870):** approvals, rework, review time and cost of real decisions, for each model and skill version, with limits that your economist sets.

- **The Economist remembers (#869):** scenarios that your reviewer approved can help in later tasks of the same asset, and disappear when the right to a source ends. It is off until you set it up.

- **The Economist explains its work in plain language (#868):** three skills cover checking a scenario's basis, comparing scenarios and submitting work. It says why a result is unavailable or an input is blocked, and never treats a published price as your price deck.

- **Submit work at any point of a conversation (#868):** the Reservoir Engineer could submit a forecast only in its first answer. Later attempts were refused with `context_binding_mismatch`.

- **Your own tools for the Economist (#998):** attach MCP servers that you already run, choose their tools and change them without a restart. They can only read, and never replace a price, cost or calculated value of a scenario.

- **Talk to the Economist (#867):** it runs as a service for any MCP chat client or over HTTP, keeps the conversation across a restart and shows review requests. It cannot approve or save. When Econobot refuses something, the employee now gets the reason.

- **A service no longer breaks after parallel tool calls (#867):** with events switched on, every question failed after a model had called several tools at once. This affected every employee that runs as a service.

- **The Economist runs on any qualified model (#866):** seven provider families work by configuration, among them your own gateway or a local server, with keys from a file, keychain, Vault or cloud identity. It submits work by naming it, not by copying it. The old Claude-only `callLLM` is deleted.

- **Published prices and royalties for the Economist (#865):** a command fetches EIA spot prices, or chosen rows of a published CSV table such as federal oil and gas sales, checks them and writes one private table that a scenario can cite. Nothing missing is filled in. [Public data](docs/public-data.md#prices-royalties-and-rates) lists eight sources with their terms.

- **Economist reads sources the shared way (#864):** `econobot` has no source reading of its own left. A connection to EIA prices that nothing used is gone; a working one follows in #865. Changes to this role are now also tested end to end.

- **Local leftovers stay out of the repository (#1099):** Git ignores local tool settings and the files that test runs leave behind, in every package.

- **Reservoir Engineer cleaned up (#1080):** its container now starts the service; before, it printed a text and stopped. The event log names all sources of a forecast and not only the first. A tool, settings, exports and notes that did nothing are gone.

- **The Reservoir Engineer can really submit its work (#1076):** a first run with a real model showed that it had to copy thousands of words exactly, and to add a field that nobody explained. Now it names the forecasts, and the server's own draft goes to the reviewer.

- **Decline fits work on real shale wells (#1068):** with b above 0, the fit failed on three published Colorado wells. It now finds the curve that is closest to the daily rates, and gives the same results as an independent tool. If rates do not decline, or fall too fast for the model, it says so.

- **Approval policies for forecasts (#862):** the owner can let a policy approve routine private forecasts of the Reservoir Engineer, with limits, a daily maximum and a stop switch. It is off by default. Reserves, field controls and capital always stay with people.

- **The Reservoir Engineer remembers and learns (#859, #860, #861):** it can use forecasts that your engineer approved earlier, follow lessons from repeated corrections, and be measured over time. Each is off until you set it up, and a person decides every step.

- **The Reservoir Engineer speaks plainly (#858):** its procedures are three skills that it loads when needed, and its always-sent text is half as long. It explains shut-in and missing months. Four new evaluation cases cover monthly production, and a hidden or filled-in month is caught.

- **Your own tools for the Reservoir Engineer (#997):** attach MCP servers that you already run, by configuration. They can only read, and never supply a rate, a volume or an assumption.

- **Talk to the Reservoir Engineer (#857):** it runs as its own service for chat clients and applications, keeps the conversation over a restart, and cannot approve or save. It gets the sources of its task by itself, and says why something is blocked.

- **Reservoir Engineer on your own model (#856):** it runs on any of seven model families, with keys from files, Vault, a keychain or a cloud identity, and does not start on a model without a passed check for its role. `curve-smith` no longer uses the old model client.

- **Live public production data (#855):** the Reservoir Engineer's server imports monthly production from Colorado and the US Gulf, straight from the regulators' files. It lists shut-in and missing months, counts corrected reports once, and refuses lease totals. [Public data](docs/public-data.md) is the new shared list of what the agents can use.

- **Reservoir Engineer reads sources the shared way (#854):** `curve-smith` uses the shared connector runtime for permission, hash, age and format checks, and its own copy is gone. Its private configuration changes, see [how to move it](servers/curve-smith/docs/EMPLOYEE_INPUTS.md#move-a-010-binding). Changes to this role are now also tested end to end.

- **Shared agent wiring (#1054):** one function builds an agent with its limits, events and context, and one launcher starts any agent as a service. The Geologist uses both, and its own copies are gone. The other agents switch in their milestones.

- **Current Claude models (#1063):** servers that write their own analysis no longer force a tool, which Claude refuses from Opus and Sonnet 5.5 and Fable 5.1. An answer that was cut off or refused never counts as a result.

- **Safer Python libraries (#1061):** the Python packages had never been checked for known vulnerabilities. Eleven that we ship had some, three of them critical. All are updated, together with ADK 2.17.1, and none is left. The weekly run now checks every npm and Python library.

- **Agent guide (#1053):** [one page](docs/agent-guide.md) says how to bring an agent to the Geologist's standard: what is shared, what the agent adds, in which order, and when it is done.

- **Fewer CI runs (#1049):** a change to shared code checks the Geologist, which uses all of it, instead of all fourteen roles. Library and CI changes still check every role. Files that an earlier run tested are not tested again, also when a merge comes before that run has finished. A pull request that breaks a delivery rule stops before anything else starts. Editing a pull request's description no longer restarts its checks, and Dependabot no longer restarts its open updates after every merge.

- **Library updates (#1044):** TypeScript 7, Biome 2.6, the Anthropic library 1.23, the Google model library 3.12, `ssh2` 2, `zod` 4.6 and current GitHub Actions. Requests to Claude use API version 2026-10-21. `google-auth-library` stays at 10, because the Google model library does not accept 11 yet.

- **Clean-up after milestone 08 (#1039):** Geowiz no longer offers eight inputs that had no effect, and refuses inputs that it does not know. About 600 lines of code without any use are gone; [the migration guide](sdk/MIGRATION.md) lists each export. [SECURITY.md](SECURITY.md) described protections of a component that was deleted, and now describes the real ones. Settings that nothing reads are no longer documented.

- **Lighter CI (#1041):** a change now runs only what it can affect. One employee never runs another, and a merge that its pull request already tested is not tested again. The Geologist runs end to end when its code or shared code changes. The other thirteen do so once a week and before a release, until their milestones start. About 1,800 lines of result bookkeeping are gone: the final check asks whether every selected job passed. See the [CI guide](docs/ci.md). A failed job can be run again by itself, and its output starts with the first failing test. Installing `uv` gets a second try.

- **Node 26:** CI, containers and packages use Node 26. Older versions are no longer supported. The version is set once, in `.nvmrc`.

- **Safer dependencies:** the npm packages we ship had 62 known vulnerabilities, two of them critical, almost all through libraries of libraries. One moderate one is left, in the web adapter of the official MCP library, which does not allow the fixed version yet. An unused MCP package that Google's library brought along is gone.

- **Milestone 08 clean-up:** the delivery plan, architecture and topology pages now cover the Geologist milestone. A review of the code that it changed found one unused type, which is removed.

- **More well logs, and seismic (#1034):** the Geologist measures LAS 1.2 and wrapped LAS logs, and accepts real files that it used to refuse for one curve without a unit, a repeated header item or a rounding difference. Of 1,561 public Kansas logs, 1,556 now work. It also describes DLIS and WITSML logs and SEG-Y seismic, without interpreting them.

- **Maps, tables, databases and feeds (#852):** the Geologist can now describe approved GeoJSON, shapefile, GeoPackage, KML, Excel, Access, text-table and RSS or Atom files: what they hold, where, in which units, and what is missing. It never interprets them. The [formats and public data guide](servers/geowiz/docs/FORMATS.md) says which formats are in or out and why, where public geological data is, and how to get it into Geowiz.

- **Old well logs (#1021):** an operator can allow well logs of up to 100 years old, with their true date. It works only for a connector that reads nothing but LAS files, because prices, forecasts and title records do go out of date. The usual limit stays one year unless the operator changes it. The review shows the age of every source.

- **Owner's policies (#831):** an owner can let a policy approve routine private findings, instead of a person each time. It needs current qualification and can also require fresh sources, limits on values, a daily maximum and a good scorecard. A stop switch takes effect at once, also for approvals that were not used yet, and a person can undo any of them later. Commitments, bids, filings, publication and deletion always need a person; that is fixed in code. Geowiz is the first server to support it, and nothing changes unless an owner sets it up. See ADR 0005.

- **The Geologist can learn from corrections (#826):** when a reviewer asks for the same change on two tasks, it is proposed as a lesson in the reviewer's own words. It applies only after the reviewer approves it, and can be forgotten. Corrections that disagree are shown together, and neither wins silently. A lesson cannot give authority or count as evidence. A lesson can also become a skill edit, which is blocked if any score gets worse and otherwise goes through normal code review.

- **Scorecards for real work (#834):** see how an employee does on work that people reviewed: approval, rework, review time and faults found later, for each model and skill version. Alerts show a version that got worse, and a gate says `insufficient_evidence` instead of passing on too little data. The records stay on the operator's machine and hold no findings, reasons or questions. The Geologist service and Geowiz's review command supply them; other employees join in their own milestones.

- **The Geologist can remember (#823):** a reviewer can keep an approved finding so that later tasks on the same asset can use it, with its task, review and source revisions. Drafts, chat answers and model output are never remembered, and the employee has no way to add or change a memory. A finding stops being used when its source is revised or no longer allowed, when it expires, or when the reviewer makes the employee forget it. Search is by words for now, and its measured limits are documented. Set `GEOLOGIST_MEMORY_CONFIG_FILE`. The store is shared code; other employees join in their own milestones.

- **Skills for the Geologist (#820):** the Geologist's procedures are now separate skills in the open Agent Skills format: LAS quality review, formation analysis and review preparation. It reads one only when a task needs it, and records which version it used. Skills ship with the package and are checked against a lock at startup. Text in a well log or a message can never become a skill, and no skill can add tools, run code or approve work. The loader is shared, so the other employees can add theirs in their own milestones. This also fixes a fault from #821: Geowiz refused to prepare a review once a conversation had an earlier turn.

- **OpenAI compatibility proven (#1024):** the OpenAI-compatible provider is now tested against the official OpenAI client's own definitions. A server that lacks tool calls or JSON-schema output is named as such instead of looking like an outage, and a gateway that answers with another model no longer passes the model check. A small [trial kit](docs/model-trial/README.md) lets anyone try a model service in minutes, and the model guide now says where to start.

- **More tools for the Geologist (#996):** the Geologist can use tools from MCP servers that its owner attaches, next to Geowiz's, in the same conversation. Set `GEOLOGIST_TOOLS_CONFIG_FILE`. Attached results are named by origin, never count as reviewed evidence, and cannot fill in missing log values.

- **Attach your own MCP servers (#995):** an owner can attach several existing MCP servers to an employee by configuration, and choose which tools it may read from. Each tool is approved exactly as reviewed; if the server changes it, it stops being available. Results are marked as untrusted and never become evidence or approval. Tools that write stay unavailable. This is the shared mechanism; the Geologist adopts it in #996.

- **Talk to the Geologist (#821):** people can reach the Geologist from any chat client that supports MCP `2026-07-28`, over an HTTP API with live progress, or from a terminal. It remembers the conversation about a task, can be cancelled, and continues after a restart. Only enrolled people get in, with a private token or an OAuth2 sign-in. Chat can show review requests but cannot approve or save. The service is shared; the other employees join in their own milestones.

- **Current MCP libraries (#1023):** every server and employee now uses the TypeScript MCP libraries 2.6.0 and the Python library 2.4.0, with protocol `2026-07-28`. Older protocol versions are still refused, and the libraries' experimental extensions stay off.

- **Contact and cleanup (#1023):** security and conduct reports go to `support@ascendvent.life`; the repository link in `package.json` is corrected; four leftover output files from removed Geowiz tools are deleted.

- **Live source transports (#819):** Geowiz can read LAS files over HTTPS, SFTP and S3-compatible object storage, with OAuth2 client-credentials sign-in. Each source must be below an allowed folder, on the declared network and behind trusted TLS or a pinned SSH host key; anything else is refused before a credential is sent. Redirects are never followed. An SFTP private key can now be stored as a source credential. `check_geowiz.py --live-sources` runs an opt-in check of a real location. No operator data room is qualified yet.

- **Pluggable connectors (#817):** the connector runtime now selects transport, sign-in and format separately, so a new source needs configuration and at most one small adapter. JSON joins LAS and CSV. Expiring credentials are renewed once before a read, retried once if the source refuses them, and never shared between employees or sources. Every plug-in runs the same published conformance checks. Connector configuration 0.2.0 adds the separate selections, JSON sources and a paged, separately permitted `list` operation; 0.1.0 files work as before. Access checks, hash verification, audit and private snapshots are unchanged, and a grant revoked during parsing is now audited as denied. Geowiz and Econobot use the new interface. See `connectors/README.md`.

- **Bring your own model (#816):** an operator can run the Geologist on any qualified model by configuration alone: a vendor API, Vertex AI, Bedrock, Azure, or any OpenAI-compatible server, including local and internal ones. Model profile 0.2.0 adds the provider family, region, API version, residency, private certificates (CA and client) and an operator allowlist of endpoints and residencies; Python and TypeScript share one rule fixture. A 0.2.0 profile loads only with a passed tool-call conformance report and role qualification for that exact profile. Token counting no longer uses private ADK or genai interfaces; providers without a public counter use a documented upper bound. Provider failures report `model_unavailable`, with no switch to another model. Geowiz synthesis supports Gemini, Gemini on Vertex AI, Claude and OpenAI-compatible servers, and refuses the Claude cloud providers at startup. Version 0.1.0 files work as before. All evidence is offline. See `docs/model-providers.md`.

- **Additional MCP tools (proposed, #995–#1010):** document owner-configured multi-server tool bindings, per-agent topology/sequence/state integration, guarded discovery/credentials/authority and a shared-foundation → 14 role adoptions → end-to-end milestone issue map. Documentation only; compatible backend replacement remains distinct from the unimplemented additive mechanism.

- **Proposed workflow diagrams:** add topology, sequence and state diagrams for all fourteen specialist agents and overall optional orchestration, with exact data handoffs, conversational/autonomous activation, agent/harness boundaries, Chief of Staff entry/delegation and reactive signals, HITL ownership, judges and eval placements. Separate current standalone/review behavior from the proposed two-role pilot and future fleet.

- **Credential resolver (#815):** model, MCP and source credentials now resolve by reference through one owner-scoped resolver, with matching Python and TypeScript behavior. `secret:vault`, `secret:keychain` and `identity:gcp` join `file:`. Rotated keys are picked up after a short cache period without a restart; a revoked key or unreachable backend fails with `credential_unavailable`; another employee's reference is denied. Every use is audited by fingerprint, never by value, and a failed audit refuses the credential. The Geologist and Geowiz adopt it through optional settings; existing `file:` setups are unchanged. Backends are tested with fakes. Using cloud identity for a model needs #816, and for a source #819. See `docs/credentials.md`.

- **Maintainability gate (#984):** CI now fails a change that adds an over-limit function, makes a recorded one more complex, adds explicit `any`, or copies a 10+ line block, measured against what exists so older code does not block work. Limits (tool defaults): Biome cognitive complexity 15; Ruff complexity 10, 5 arguments, 12 branches, 6 returns, 50 statements; jscpd 10 lines / 70 tokens. `scripts/ci-maintainability.mjs` checks each package's `maintainability-baseline.json` (362 existing entries recorded across 35 packages); on PRs, baseline growth, new `any` exemptions, raised limits, added suppression comments, changed lint scope or ignore settings, widened copy-paste settings and new copy-paste fail unless a maintainer adds the `maintainability-approved` label (full list in `docs/ci.md`). `noExplicitAny` is an error in every TypeScript package except the two SDK interop files and three baselined test files. Adds `pnpm maintainability`, jscpd 5.4.3 and docs in `CONTRIBUTING.md` and `docs/ci.md`.

- **SDLC completion judges the newest run of each check (#987):** `pnpm sdlc complete` treated every run as current, so a CI run cancelled when a PR body was edited kept a merged, green issue locked (seen on #813). Completion now keeps only the newest run per workflow and check name; a later failure, a pending or queued re-run (no start time counts as newest) still blocks, and ties fail closed. `docs/sdlc.md` explains the behavior and why to write the PR description before opening the PR.

- **Demo and placeholder cleanup (#813):** delete Geowiz's GIS, Access, document, seismic, ARIES, DLIS and WITSML processors, which returned hard-coded demo records, and the five Geowiz/Geologist tools that could only answer `unsupported_capability`. Geowiz and the Geologist now list only LAS tools with a working path; any non-LAS source returns `unsupported_capability`, never demo data. Remove the unused SDK `FileIntegrationManager`/`FileFormatDetector` layer and its parsers (breaking SDK 0.5.0, see `sdk/MIGRATION.md`), which drops 235 transitive packages. Narrow the evaluations tool registry, replace the Geologist's five refusing-tool eval cases with one unsupported-format boundary case, and correct the orchestrator stub description.

- **HTTP denial audit repair (#810, approved within #693):** use the existing `blocked` event status and `errorCode: access_denied` in thirteen packaged launchers. Ordinary anonymous/scope denials retain 401/403 and valid redacted audit events; an unavailable required audit sink still blocks access with 503. Delete the invalid `denied` status and unsupported nested error shape without changing identity, tool scopes or review authority.

- **Standalone technical qualification (#693):** require installed HTTP catalog/authentication, two-provider native work, exact enrolled review, server restart and current source-revocation evidence across all fourteen roles. Execute bounded external-MCP, non-ADK external-employee and input-only compositions; bind all 27 applicable adapter scenarios to captured outcomes. Publish revision/run/attempt/profile/lock-bound technical reports through the existing actual-job/artifact gate, with explicit selective, infrastructure and professional-acceptance limits. Preserve baseline tests, caller-input utilities and existing role evaluators; add the finite qualification runbook. Remove inherited Node test-runner context before isolated extraction tests, require actual child execution, and validate current external-fixture timestamps and the owning QA configuration.

- **SDK archive compatibility (#692):** update Geowiz/Reporter extraction guards for the SDK's exact root migration guide, validate its package identity, and retain private-data/link/scorecard controls. Add foreign-package, nested-content, directory and spoofed-name faults with a required passing baseline.

- **Obsolete runtime removal (#692):** retire the unused TypeScript employee loop, context map, endpoint/runtime/configuration, polling/compensation and file wrapper APIs with an explicit SDK 0.4 migration. Clean SDK output before compilation and exclude retired binaries from packed artifacts; preserve supported MCP/model/domain/source/review helpers and existing installed consumer checks. Remove displaced tests/workers/manifest script, align Research HTTP policy names to its actual registry, and refresh stale configuration/docs.


- **Fourteen-role CI qualification (#691):** audit all role profiles, locks, existing package guards and complete test ownership; publish actual revision/run/attempt-bound job and artifact results with explicit unaffected and infrastructure states. Remove the empty generic-caller job/driver and ownership-only SDK tests with a version-two plan. Run complete MCP suites once in selected owning jobs while retaining unselected, shared, Geowiz and unknown suites in workspace. Remove obsolete root test exclusions and reject empty discovery. Supersede stale PR events while preserving every distinct merged-push revision; keep existing evaluators, coverage thresholds and human acceptance limits.

- **Investment Chair employee (#690):** replace the generic caller and second Decision model/heuristic path with current specialist-review, mandate, exact spend/bid and portfolio comparisons. Preserve dissent and limits; reuse private context, configured qualification and separately enrolled human review. Register the final native role and independent source/wheel/archive checks; 43 provisional cases preserve the initial 42 judgments and add the shared provenance boundary.

- **Infrastructure Planner employee (#689):** replace source-free engineering heuristics and the second server model runtime with supplied capacity/unit, declared map coverage, exact quote rounding and attributed requirement/conflict packets. Reuse installed model/context/source/evaluation/review components, current rights and separately enrolled private review; add 41 provisional frozen cases, actual native return grading, independent peer and source/wheel/production archive checks.

- **Research HTML collection (#800):** replace the retained helper's repeated backtracking regex passes with forward-only text extraction. Killable regression workers cover malformed markup below the existing source cap; installed JavaScript checks verify the repaired export. Preserve source limits, native role behavior and human review boundaries.

- **Research Analyst employee (#688):** source-bound native research with exact UTF-8 witnesses, truthful dates/coverage/deduplication and preserved disagreements. Use installed model/context/evaluation/review helpers, current operator-file and normalized snapshot rights, separate enrolled exact human review and private recording. Replace the second MCP model runtime and arbitrary output paths; qualify actual native returns, independent peers and installed source/wheel/archive artifacts. Starter labels remain provisional and professional acceptance remains separate.

- **Research evidence repair (#709):** replace invented competitor activity/threat, generic market findings, forecasts and source-count confidence with bounded captured-source quotes, explicit dates and coverage gaps. Keep model interpretation unverified, defer unavailable or unsupported results, and validate exact normalized UTF-8 witnesses. Preserve both MCP tools and shared model wiring; remove fabricated defaults and fake-key network tests.

- **Development qualification regression (#687):** distinguish option membership order from scheduling priority and master-plan progress comparison order. An additional actual-backend unit fixture protects valid reordered options without changing the frozen 46 research labels.

- **Development review transport (#687):** give the protected native fixture explicit 30-second request/45-second total budgets for installed qualification, retain the 60-second child deadline, and expose only fixed timeout diagnostics. Document equivalent operator settings.

- **Development Planner employee (#687):** bounded supplied-priority alternatives with dependency/calendar/resource constraints, phases/milestones, exact line-rounded quoted scope and dated reported schedule/budget/safety/quality. Native configured runtime, private context, original-byte citations and independent provisional 46-case qualification bind separate exact asset-owner review and private recording. Remove heuristic/default/fallback exports, generic wrappers, arbitrary output paths and obsolete inline shape fixtures. Require source/wheel/production archive, native/external/client and installed-verifier controls; full evidence bundles use a bounded 16 MiB reader while individual inputs retain smaller limits. No adopted-plan, capital or execution authority and no Docker additions.

- **Drilling Engineer employee (#686):** supplied design/options, exact MD/TVD/datum and quoted-cost/sequential-schedule checks, hazard/offset evidence and cited proposed observations. Installed native model/context/review helpers and independent provisional qualification bind enrolled engineer private recording. Delete fixed engineering/rate/risk defaults, global LLM fallback exports, old wrappers and inline shape fixtures. Require exact Drilling CI/source/wheel/archive/client journeys; no operational authority or Docker additions.

Changes after the latest `main` merge. Final technical qualification and later human
MVP acceptance work are tracked in the [delivery plan](docs/mvp-release-plan.md).

### Added

- **Employee contracts and delivery plan:** independently installable task,
  evidence, context and review contracts; role charters; separate BYO model-key
  and external-agent requirements; ordered issue-to-develop delivery commands
  and Git guards. (#567, #568, #571–#573, #664, #665, #675, #696, #698)

- **Configurable evaluations:** versioned profiles and frozen datasets, independent
  financial checks, observed QA results, and required reference qualification.
  Technical fixture results and professional acceptance are recorded separately.
  (#577, #666, #667, #711, #716)

### Changed

- **Refactor delivery boundary:** finish the 14 standalone role workflows,
  displaced-runtime deletion and integrated technical qualification. Keep the
  optional coordinator, human MVP acceptance and main release in later phases;
  remove new Docker packaging from the current refactor requirements. Reconcile
  issue scopes, stale reference labels and architecture rollout counts.

- **Title Analyst employee:** exact examination, instrument and policy exports;
  separate record/operating/depth holdings and rational WI/whole burden bases;
  original UTF-8 citations, explicit inventory/coverage blockers and proposed
  observations. Native configured providers, private retained context, actual
  output grading and installed qualification precede enrolled human private
  recording. Source-less guesses/shim exports, old wrappers and inline shape
  evals are removed; Title has its own required qualification job and five
  caller-only roles remain. The shared client's compatibility inventory now
  follows the same five remaining wrappers; native Title owns its source and
  external-MCP checks. Provisional fixtures establish no record authenticity,
  complete county coverage, professional acceptance or title clearance. (#685)

- **Market Analyst employee:** exact mandate/series/assumption exports, independent
  time-series and unit checks, native configured providers, private retained context,
  actual-output grading and installed qualification before separate human review.
  Recording binds the exact scenario packet and remains idempotent after restart.
  Retained advisory queries use configured synthesis with owner checks; obsolete
  global wrappers and inline evals are removed. Market has a required native,
  external-tool, source/archive/wheel and container CI job; six callers remain.
  Fictional prices and provisional labels establish no commercial accuracy,
  licensed-feed entitlement, professional acceptance or transaction authority. (#684)

- **Market source repair:** missing/failed EIA access leaves unavailable prices;
  source periods, units and retrieval times remain distinct. Host-selected private
  observations and reviewed scenario assumptions replace name-derived competitor
  metrics. Shared model interpretation stays advisory and cannot populate factual
  fields. Unsupported forecasts, volatility and confidence defaults are removed;
  key-scoped caches and exclusive private exports preserve the source boundary.
  Volatile key handles and cache generations reject cleared in-flight work;
  export tests inspect the same open file handle after denied writes.
  The employee workflow is adopted separately in #684. (#708)

- **Legal Analyst employee:** exact matter/corpus/checklist sources, backend-computed
  UTF-8 citations, declared scope/effective-date eligibility and explicit question/
  source/conflict coverage. Native configured providers, retained private context,
  actual-output grading, installed qualification and enrolled human review bind
  the exact private memo. Default risk/cost/timeline derivations, keyword rules,
  silent LLM fallbacks and old wrapper/eval paths are removed. Legal has its own
  required native, trace and artifact CI job; seven caller wrappers remain.
  Citation validity and fixture qualification do not establish legal entailment,
  professional licensing, acceptance or clearance. (#683)

- **Risk Analyst employee:** exact register/policy/joint-scenario sources,
  durable native context, independent actual-output checks, enrolled human
  review and installed qualification before private recording. The initial
  deterministic method discloses assumptions and preserves policy blockers;
  unsupported scores, financial proxies, unseeded sampling and caller-selected
  writes are removed. Risk now has required native/package/container CI gates.
  Shared caller controls now cover the eight remaining wrappers; Risk's
  protected external-tool controls belong to its native employee package.
  Fixture success does not establish field calibration or professional acceptance. (#682)

- **CI fixture maintenance:** Reporter configuration/HTTP bootstrap controls
  create current synthetic grant/evidence dates when running against the real
  clock. Fixed-clock review fixtures and production expiry checks remain intact.
  This repairs a workspace gate exposed while qualifying #681.

- **Independent packages:** separate specialist agents and MCP tool servers in
  the monorepo, ADK/Python agent authoring, and package-local setup, source/wheel/
  archive exports and container verification. Orchestration remains optional.
  (#385, #498, #527–#543, #578, #597, #674, #679)

- **Reviewed employee workflows:** Geologist, Reporter, QA, Economist and Reservoir Engineer now have
  source-bound private context, configurable scorecards, human review and
  restart/resume paths. Displaced TypeScript agent paths were removed for these
  migrations. Reservoir binds exact production/basis/assumptions exports to
  finite forecasts, independent synthetic numerical checks and qualified human
  private-save review. Required CI includes its native, package and container
  journeys. (#541, #542, #669, #671–#674, #680, #681)

- **MCP interoperability and trust:** stateless MCP 2026-07-28 clients, explicit
  identities/scopes, schema and error validation, bounded discovery/preflight retries,
  cancellation, current source grants and redacted correlated events.
  (#574, #668, #670, #677–#679, #722)

- **Contributor and CI workflow:** package-local verification, isolated reference
  checks, required native trace grading, affected-unit PR qualification, early
  workspace feedback and full merge/manual checks with serialized workspace
  tests on the constrained runner. (#498, #674, #680, #744, #754)

### Fixed

- **Private-file read allocations:** allocate from the observed file size plus a
  growth sentinel while retaining byte limits, ownership/mode checks, snapshot
  consistency and strict UTF-8 validation. This removes repeated 8 MB allocations
  for Legal's small current-configuration files. Native qualification reports
  safe phase, elapsed/deadline and actual request counts for bounded failures.
  Existing source checks, evaluation labels and approval gates remain in force. (#788)

- **Employee context:** shared dependencies are checked once per authorization
  phase, with fresh checks across delivery boundaries. Exports validate captured
  task/checkpoint/record metadata after the final authority await and reject
  expired, changed, corrupt or rebound content. (#755, #757)

- **Source and numerical fidelity:** replace geological guesses, invented
  confidence, estimated QA passes, fabricated economic results and type-curve
  percentiles with observations, unavailable states and independently checked
  calculations.
  (#671, #710–#712, #716)

- **SDK and runtime safety:** bounded fenced-JSON parsing, explicit protocol/tool
  failures, current checkpoint lineage and removal of the anonymous job poller.
  (#571, #677, #680, #722)

## In main — 2026-04-17

Verified at [merge commit 6a23be1](https://github.com/ryemyster/ShaleYeah/commit/6a23be132ee099cb48f566a7f31d3549c80cf40c)
([PR #291](https://github.com/ryemyster/ShaleYeah/pull/291)). This snapshot has no
version tag; the former provisional `2.1.0 — TBD` heading has been retired.

- Kernel execution, dependency hints, resource references, canonical data,
  session persistence, caching, circuit breakers, retries, cancellation and
  partial-result handling were already merged.
- Shared LLM integration, EIA access, Monte Carlo sampling, demo fixture handling
  and the associated documentation/security changes were already merged.
- The recorded `2.0.0` history and full main-branch notes are preserved in the
  [changelog at that merge](https://github.com/ryemyster/ShaleYeah/blob/6a23be132ee099cb48f566a7f31d3549c80cf40c/CHANGELOG.md).
