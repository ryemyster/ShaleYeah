import json
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

PACKAGE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PACKAGE_ROOT.parents[1]


def test_adk_manifest_exists_inside_geologist_package() -> None:
    manifest = (PACKAGE_ROOT / "agents-cli-manifest.yaml").read_text()

    assert 'name: "geologist"' in manifest
    assert 'agent_directory: "app"' in manifest
    assert 'deployment_target: "none"' in manifest


def test_adk_python_entrypoint_exists_inside_geologist_package() -> None:
    from google.adk.agents import Agent
    from shaleyeah_employee.models import ConfiguredModel

    from app.agent import app, root_agent

    assert isinstance(root_agent, Agent) and app.name == "app"
    assert isinstance(root_agent.model, ConfiguredModel)
    assert root_agent.model.model == "unconfigured"


def test_architecture_mode_is_explicit_and_not_misclassified() -> None:
    from app.agent import INSTRUCTION

    mode = "Stand-alone Agent with Progressive Disclosure (Skills)"
    assert mode in (PACKAGE_ROOT / ".agents-cli-spec.md").read_text()
    assert mode in INSTRUCTION


def test_the_package_installs_only_the_shared_units_and_holds_no_copy_of_them() -> None:
    project = tomllib.loads((PACKAGE_ROOT / "pyproject.toml").read_text())["project"]
    assert project["dependencies"] == [
        "shaleyeah-contracts==0.3.0",
        "shaleyeah-employee-runtime[adk,service]==0.1.0",
        "shaleyeah-evaluations==0.3.0",
        "shaleyeah-mcp-client==0.3.0",
    ]
    for name in ("model_provider", "employee_events", "working_context"):
        assert not (PACKAGE_ROOT / "app" / f"{name}.py").exists(), f"{name} only repeated a shared module"


def test_the_containers_start_command_starts_the_service(monkeypatch) -> None:
    """Containers are only built in CI, so a renamed import would otherwise be found by an operator."""
    dockerfile = PACKAGE_ROOT / "Dockerfile"
    if not dockerfile.exists():
        pytest.skip("the extracted source package has no Dockerfile")
    line = next(line for line in dockerfile.read_text().splitlines() if line.startswith("CMD "))
    command = json.loads(line.removeprefix("CMD "))
    assert command == ["python", "-I", "-m", "app.service"]
    monkeypatch.delenv("GEOLOGIST_SERVICE_CONFIG_FILE", raising=False)
    started = subprocess.run([sys.executable, *command[1:]], capture_output=True, text=True, timeout=60)
    assert started.returncode != 0
    assert "Set GEOLOGIST_SERVICE_CONFIG_FILE" in started.stderr


def test_repo_root_does_not_become_an_adk_project() -> None:
    for file_name in ("agents-cli-manifest.yaml", "pyproject.toml", ".agents-cli-spec.md"):
        assert not (REPO_ROOT / file_name).exists(), f"{file_name} must not be added at repo root"

    assert not (REPO_ROOT / "app" / "agent.py").exists()


def test_geologist_agent_has_no_dangling_npm_surface() -> None:
    for file_name in ("package.json", "tsconfig.json", "biome.json"):
        assert not (PACKAGE_ROOT / file_name).exists(), f"{file_name} is dangling agent npm debt"

    assert not (PACKAGE_ROOT / "src" / "agent").exists()
    assert not list((PACKAGE_ROOT / "tests").glob("*.test.ts"))
