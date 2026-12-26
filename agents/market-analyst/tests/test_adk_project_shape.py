import json
import subprocess
import sys
from pathlib import Path

import pytest

PACKAGE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PACKAGE_ROOT.parents[1]


def test_adk_manifest_exists_inside_market_analyst_package() -> None:
    manifest = (PACKAGE_ROOT / "agents-cli-manifest.yaml").read_text()

    assert 'name: "market-analyst"' in manifest
    assert 'agent_directory: "app"' in manifest
    assert 'deployment_target: "none"' in manifest


def test_repo_root_does_not_become_an_adk_project() -> None:
    for file_name in ("agents-cli-manifest.yaml", "pyproject.toml", ".agents-cli-spec.md"):
        assert not (REPO_ROOT / file_name).exists(), f"{file_name} must not be added at repo root"

    assert not (REPO_ROOT / "app" / "agent.py").exists()


def test_market_analyst_agent_has_no_dangling_npm_surface() -> None:
    for file_name in ("package.json", "tsconfig.json", "biome.json"):
        assert not (PACKAGE_ROOT / file_name).exists(), f"{file_name} is dangling agent npm debt"

    assert not (PACKAGE_ROOT / "src" / "agent").exists()
    assert not list((PACKAGE_ROOT / "tests").glob("*.test.ts"))


def test_the_containers_start_command_starts_the_service(monkeypatch) -> None:
    """Containers are only built in CI, so a renamed import would otherwise be found by an operator."""
    dockerfile = PACKAGE_ROOT / "Dockerfile"
    if not dockerfile.exists():
        pytest.skip("the extracted source package has no Dockerfile")
    lines = dockerfile.read_text().splitlines()
    command = json.loads(
        next(line for line in lines if line.startswith("CMD ")).removeprefix("CMD ")
    )
    assert command == ["python", "-I", "-m", "app.service"]
    monkeypatch.delenv("MARKET_ANALYST_SERVICE_CONFIG_FILE", raising=False)
    started = subprocess.run(
        [sys.executable, *command[1:]], capture_output=True, text=True, timeout=60
    )
    assert started.returncode != 0
    assert "Set MARKET_ANALYST_SERVICE_CONFIG_FILE" in started.stderr
