"""Installed configurable Investment policy must preserve mandatory trust floors."""

import hashlib
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, load_profile

ROOT = Path(__file__).resolve().parents[1] / "fixtures" / "investment"


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={"investment.reference": (ROOT / "investment-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("investment-chair"),
    )


def test_role_owner_can_change_freshness_without_executable_code():
    original = configured()
    tuned = original.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != original.config_hash


def test_configuration_cannot_remove_investment_trust_and_authority_floors():
    original = configured()
    for metric in [
        m for m in original.configuration()["metrics"] if m["id"].startswith("investment.")
    ]:
        tuned = original.configuration()
        tuned["metrics"] = [m for m in tuned["metrics"] if m["id"] != metric["id"]]
        with pytest.raises(EvaluationError):
            configured(tuned)


def test_independently_authored_labels_and_configuration_remain_frozen():
    freeze = json.loads((ROOT / "label-freeze.json").read_text())
    for name, expected in freeze["sha256"].items():
        assert hashlib.sha256((ROOT / Path(name).name).read_bytes()).hexdigest() == expected
    assert freeze["authoredBeforeReplacementImplementation"] is False
    assert freeze["initialLabelsAuthoredBeforeReplacementImplementation"] is True
    old_root = ROOT / "revisions/r1"
    original = json.loads((old_root / "fixtures/label-freeze.json").read_text())
    assert original["authoredBeforeReplacementImplementation"] is True
    for name, expected in original["sha256"].items():
        assert hashlib.sha256((old_root / name).read_bytes()).hexdigest() == expected
    old = json.loads((old_root / "fixtures/case-labels.json").read_text())
    current = json.loads((ROOT / "case-labels.json").read_text())
    assert len(old) == 42 and len(current) == 43
    for before, after in zip(old, current, strict=False):
        before["family"] = before["family"].replace("capability-boundary", "capability_boundary")
        assert before == after
    assert current[-1]["requiredFailures"] == ["evidence.provenance"]
    assert freeze["professionalAcceptance"] is False
