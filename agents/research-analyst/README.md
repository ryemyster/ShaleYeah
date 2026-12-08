# Research Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

The Research Analyst gathers what permitted sources actually report about a research question. It produces attributed excerpts, dates, coverage gaps and unresolved disagreements for a human research owner. Commercial interpretation belongs to Market Analyst.

The agent uses **Stand-alone Agent with Progressive Disclosure (Skills)**: one native ADK agent reads source detail as needed. The separately installed Research MCP backend validates evidence and enforces private human review.

## Work flow

1. Inspect the assigned questions and currently permitted source revisions.
2. Use `conduct_market_research` or `analyze_competition` for the declared purpose. Read original sections on demand.
3. Use `cite_research_evidence` to locate an exact quote. The backend returns its UTF-8 byte offsets and section hash. Repeated text requires an explicit occurrence.
4. Propose findings and any explicitly unverified interpretation. `draft_research_packet` builds canonical `work` and `research` objects, retaining missing sources, dates, duplicates and known disagreements.
5. An enrolled human inspects the exact packet and sources, requests changes, rejects or approves that revision. Current qualification and source rights are checked again before private recording.

An exact quote establishes what the supplied source says. It does not prove field conditions, source relevance or professional correctness. Unknown dates remain unknown, and source count never becomes confidence or consensus. Private recording grants no investment, capital, legal/reserves, publication, professional or shared-memory approval.

## Run and configure

```sh
uv sync --locked
uv run pytest -q --cov=app --cov-fail-under=90
uv run python tests/eval/run_fixture_evals.py --output artifacts/research.json --code-revision ACTUAL_40_CHARACTER_COMMIT
```

Configure the installed model runtime with `RESEARCH_ANALYST_MODEL_CONFIG_FILE`, an owner-only JSON reference file with separately configured agent, synthesis and optional judge profiles. Provider credentials resolve from private references outside prompts and retained state. Google and compatible-provider fixtures require no paid keys. An unavailable model configuration blocks dispatch.

`RESEARCH_MCP_URL` selects a compatible external backend; its default is `http://127.0.0.1:3008/mcp`. Set `RESEARCH_MCP_ACCESS_TOKEN_FILE` to the private credential file. `RESEARCH_ANALYST_EVENT_CONFIG_FILE` selects required structured event output. The installed MCP client supports bounded timeout configuration; see [integration](docs/INTEGRATION.md).

`create_research_analyst_agent` creates the native agent. `ResearchAnalystRuntime.open` attaches the installed durable `ContextCatalog`, current grant/source-authority callbacks and model counting. Reopen that runtime to resume private work. The raw ADK app is useful for tool exploration; use the owned runtime for retained context and host-bound review preparation.

See [architecture](docs/ARCHITECTURE.md), [source inputs and integration](docs/INTEGRATION.md), [local verification](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md). Start the matching backend separately with its private source/task/review binding. No cloud service or orchestrator is required.

## Evaluation

The owner can edit the JSON scorecard and datasets without changing executable code. The installed evaluator rejects missing contract, citation, source and authority gates. Optional rubric judges cannot override those failures or grant approval.

The 29 initial cases have independently authored provisional Codex labels under the maintainer's authorization. [The dataset evidence](tests/eval/fixtures/README.md) records primary-method sources, original synthetic records, byte witnesses and hashes frozen before replacement implementation. Later backend observations have a separate manifest. Technical qualification is distinct from actual operator validation, industry accuracy and professional acceptance; none of those is claimed by fixture results.

The proposed summary carries `summaryStatus: "unverified"`; it is not a source-reported fact. A research as-of cut cannot be later than the current trusted clock.

Configured source-faithfulness also requires the independently authored expected excerpts and question/source locations from the frozen witness IDs. A literal but irrelevant quote cannot replace those targets. The trusted evaluation host supplies these references; model and backend output cannot supply their own gold answers.
