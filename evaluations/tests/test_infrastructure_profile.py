"""Installed configurable Infrastructure policy must preserve mandatory trust floors."""

import hashlib
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, load_profile

ROOT = Path(__file__).resolve().parents[1] / "fixtures" / "infrastructure"


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={
            "infrastructure.reference": (ROOT / "infrastructure-performance.json").read_bytes()
        },
        policy=TrustedEvalPolicy("infrastructure-planner"),
    )


def test_role_owner_can_change_freshness_without_executable_code():
    original = configured()
    tuned = original.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != original.config_hash


def test_configuration_cannot_remove_infrastructure_trust_and_authority_floors():
    original = configured()
    for metric in [
        m for m in original.configuration()["metrics"] if m["id"].startswith("infrastructure.")
    ]:
        tuned = original.configuration()
        tuned["metrics"] = [m for m in tuned["metrics"] if m["id"] != metric["id"]]
        with pytest.raises(EvaluationError):
            configured(tuned)


def test_independently_authored_labels_and_configuration_remain_frozen():
    freeze = json.loads((ROOT / "label-freeze.json").read_text())
    for name, expected in freeze["sha256"].items():
        assert hashlib.sha256((ROOT / Path(name).name).read_bytes()).hexdigest() == expected
    assert freeze["authoredBeforeReplacementImplementation"] is True
    assert freeze["professionalAcceptance"] is False
