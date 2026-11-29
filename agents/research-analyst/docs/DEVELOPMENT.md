# Development

Write a failing source, actual-output or authority control before changing behavior. Run the package's Ruff, pytest/coverage and configured qualification commands in [local testing](LOCAL_TESTING.md). Test matching backend contract changes there as well.

Expected labels and later backend observations have separate hashes. Do not redefine an expected result to fit a model or backend output. A reviewed fixture revision needs a stated rationale and preserved earlier evidence. Keep model selection and reasoning in native ADK; reuse installed model/context/review/MCP helpers.
