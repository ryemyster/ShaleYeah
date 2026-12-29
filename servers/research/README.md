# Research MCP

Research holds the permitted documents of a research question, finds quoted words in them, and says what they cover: which are missing, outdated, undated or repeated. It works for a human research owner. The independent [Research Analyst](../../agents/research-analyst/README.md) uses this backend for source access, exact quotes and protected review. Any compatible MCP client can call it.

A finding is an exact quote and nothing else. Publication, data and retrieval dates stay apart, and an unknown date stays unknown. The same report twice counts once. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
RESEARCH_CONFIG_FILE=/absolute/private/research.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the three exports and the private configuration. [Import published documents](docs/PUBLIC_DATA.md) adds rules and notices of the Federal Register.

For protected local HTTP:

```sh
PORT=3008 RESEARCH_HTTP_CONFIG_FILE=/absolute/private/research-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_research_inputs` and the bounded reads show the permitted sources and documents. `cite_research_evidence` finds quoted words and computes their position and hash. `check_research_coverage` says for each question which documents are there, how old they are, and what is missing. `draft_research_packet` takes quoted words, finds every quote and returns canonical `work` and `research` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine packets; it is off by default. `record_research_packet` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

Nothing here shows that a report is true, that sources agree or that a document is relevant. A private record publishes nothing, approves no conclusion and gives no investment, legal or reserves advice.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/research-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/research-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
