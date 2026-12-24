import json
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest


def test_economist_has_one_native_surface_and_own_configurable_job_evals():
    root = Path(__file__).parents[1]
    for name in ("package.json", "tsconfig.json", "biome.json", "src/agent", "dist/agent"):
        assert not (root / name).exists(), f"Displaced employee surface remains: {name}"
    for name in (
        "app/agent.py",
        "app/context_runtime.py",
        "app/review_supervision.py",
        "pyproject.toml",
        "uv.lock",
        "agents-cli-manifest.yaml",
        "tests/eval/performance_profile.json",
        "tests/eval/datasets/economist-performance.json",
    ):
        assert (root / name).is_file(), f"Required employee surface is missing: {name}"


def test_direct_imports_have_declared_installable_dependencies():
    root = Path(__file__).parents[1]
    config = tomllib.loads((root / "pyproject.toml").read_text())
    assert set(config["project"]["dependencies"]) >= {
        "shaleyeah-contracts==0.3.0",
        "shaleyeah-evaluations==0.3.0",
        "shaleyeah-mcp-client==0.3.0",
        "shaleyeah-employee-runtime[adk,service]==0.1.0",
    }


def test_the_containers_start_command_starts_the_service(monkeypatch):
    """Containers are only built in CI, so a renamed import would otherwise be found by an operator."""
    dockerfile = Path(__file__).resolve().parents[1] / "Dockerfile"
    if not dockerfile.exists():
        pytest.skip("the extracted source package has no Dockerfile")
    lines = dockerfile.read_text().splitlines()
    command = json.loads(next(line for line in lines if line.startswith("CMD ")).removeprefix("CMD "))
    assert command == ["python", "-I", "-m", "app.service"]
    monkeypatch.delenv("ECONOMIST_SERVICE_CONFIG_FILE", raising=False)
    started = subprocess.run([sys.executable, *command[1:]], capture_output=True, text=True, timeout=60)
    assert started.returncode != 0
    assert "Set ECONOMIST_SERVICE_CONFIG_FILE" in started.stderr
