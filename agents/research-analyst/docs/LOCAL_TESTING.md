# Local verification

```sh
uv sync --locked
uv run ruff check app tests
uv run pytest -q --cov=app --cov-fail-under=90
uv run python tests/eval/run_fixture_evals.py --output artifacts/evals/research.json --code-revision ACTUAL_40_CHARACTER_COMMIT
```

Run the matching backend's `pnpm test` for actual source files, generic MCP, human CLI and native-provider review/restart/revocation. These controls use a separate real stdio backend process. A test-only adapter carries the installed HTTP client's JSON-RPC over stdio so the tests need no listening port. It does not qualify a deployed HTTP access policy. Provider responses are offline Google and compatible-provider fixtures; actual work comes from successful executing tool results and the grader reads the returned native response.

`tests/eval/eval_config.json` supplies supplementary agents-cli trace fidelity. The installed configured scorecard remains mandatory; a literal expected-response comparison alone cannot qualify research truth or authority. Freeze labels before observing results and preserve the independent label and observation manifests.

From the backend run `pnpm test:extraction` to check independent source, installed wheels, a production archive and a plain JavaScript client. Packaging verification requires declared dependency artifacts; it is distinct from production deployment.

The backend's installed extraction run separately exercises real HTTP through
its packaged launcher. Explicit HTTP fixture mode leaves the MCP client's HTTP
transport unpatched; the baseline stdio bridge remains a separate control.
Unknown modes or foreign fixture endpoints fail before dispatch. See the
[technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the required mode evidence and current acceptance limits.
