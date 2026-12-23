#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
isolation_dir=$(mktemp -d "${TMPDIR:-/tmp}/shaleyeah-evaluations.XXXXXX")
trap 'rm -rf "$isolation_dir"' EXIT
uv build --wheel --out-dir "$isolation_dir/wheels"
uv build --project ../contracts --wheel --out-dir "$isolation_dir/wheels"
uv export --locked --no-emit-local --no-hashes --output-file "$isolation_dir/requirements.txt" > /dev/null
uv venv --python 3.12 "$isolation_dir/.venv"
uv pip install --python "$isolation_dir/.venv/bin/python" -r "$isolation_dir/requirements.txt"
uv pip install --python "$isolation_dir/.venv/bin/python" --no-deps \
  "$isolation_dir/wheels/shaleyeah_contracts-0.3.0-py3-none-any.whl" \
  "$isolation_dir/wheels/shaleyeah_evaluations-0.3.0-py3-none-any.whl"
uv pip check --python "$isolation_dir/.venv/bin/python"
mkdir -p "$isolation_dir/evaluations/tests" "$isolation_dir/evaluations/fixtures" "$isolation_dir/agents/geologist/tests/eval/datasets"
mkdir -p "$isolation_dir/agents/economist/tests/eval/fixtures"
cp tests/*.py "$isolation_dir/evaluations/tests/"
cp fixtures/frozen-trace.json "$isolation_dir/evaluations/fixtures/"
cp fixtures/reporter-work-products.json "$isolation_dir/evaluations/fixtures/"
cp fixtures/production-report.json "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/reservoir "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/risk "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/legal "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/market "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/title "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/drilling "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/development "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/research "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/infrastructure "$isolation_dir/evaluations/fixtures/"
cp -R fixtures/investment "$isolation_dir/evaluations/fixtures/"
cp ../agents/geologist/tests/eval/eval_config.json "$isolation_dir/agents/geologist/tests/eval/"
cp ../agents/geologist/tests/eval/datasets/geologist-adk-reference.json "$isolation_dir/agents/geologist/tests/eval/datasets/"
cp ../agents/economist/tests/eval/fixtures/economic-oracles.json "$isolation_dir/agents/economist/tests/eval/fixtures/"
cp ../agents/economist/tests/eval/fixtures/observed-scenarios.json "$isolation_dir/agents/economist/tests/eval/fixtures/"
cd "$isolation_dir/evaluations"
env -u PYTHONPATH -u PYTHONHOME "$isolation_dir/.venv/bin/python" -I -c '
from importlib.metadata import distributions
from pathlib import Path
import shaleyeah_evaluations, shaleyeah_contracts
installed = {item.metadata["Name"].lower().replace("_", "-") for item in distributions()}
assert not installed.intersection({"google-adk", "google-genai", "anthropic", "mcp", "snowflake-connector-python", "temporalio"})
for module in (shaleyeah_evaluations, shaleyeah_contracts):
    assert Path(module.__file__).resolve().is_relative_to(Path("../.venv").resolve())
'
env -u PYTHONPATH -u PYTHONHOME "$isolation_dir/.venv/bin/python" -I -m pytest -q tests --cov=shaleyeah_evaluations --cov-fail-under=90
echo "Installed evaluation and contract wheels pass with fixture data and no agent/provider/orchestrator source."
