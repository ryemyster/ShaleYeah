"""Research qualification runs from the evaluator's own frozen fixture exports, without ADK."""

import asyncio
import importlib.util
import shutil
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError

FIXTURE = Path(__file__).parents[1] / "fixtures/research"


def runner(tmp_path):
    spec = importlib.util.spec_from_file_location(
        "portable_research_controls", FIXTURE / "run_fixture_evals.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for source in FIXTURE.glob("*.json"):
        relative = (
            "datasets/" + source.name
            if source.name == "research-performance.json"
            else source.name
            if source.name == "performance_profile.json"
            else "fixtures/" + source.name
        )
        target = tmp_path / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    module.ROOT = tmp_path
    return module


def test_all_research_controls_qualify_against_installed_deterministic_registry(tmp_path):
    module = runner(tmp_path)
    decision, _, _ = asyncio.run(module.qualification_run())
    assert decision["status"] == "passed", decision["failures"]
    assert len(decision["cases"]) == 29
    assert {case["status"] for case in decision["cases"]} == {"passed", "blocked"}
    assert decision["professionalAcceptance"] is decision["promotionAllowed"] is False


def test_independent_labels_and_later_observations_are_separately_hash_bound(tmp_path):
    module = runner(tmp_path)
    module.configured()
    file = tmp_path / "fixtures/source-oracles.json"
    original = file.read_bytes()
    file.write_bytes(original + b"\n")
    with pytest.raises(EvaluationError, match="research_label_freeze_mismatch"):
        module.configured()
    file.write_bytes(original)
    file = tmp_path / "fixtures/observed-packet.json"
    file.write_bytes(file.read_bytes() + b"\n")
    with pytest.raises(EvaluationError, match="research_observation_mismatch"):
        module.configured()
