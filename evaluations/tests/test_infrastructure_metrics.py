"""Independent checks of actual backend captures and pre-authored corruptions."""

import copy
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import infrastructure

ROOT = Path(__file__).resolve().parents[1] / "fixtures" / "infrastructure"
LABELS = json.loads((ROOT / "case-labels.json").read_text())
METRICS = {
    "infrastructure.source_faithfulness": "source_faithfulness",
    "infrastructure.scope_revision_consistency": "scope_revision_consistency",
    "infrastructure.capacity_unit_consistency": "capacity_unit_consistency",
    "infrastructure.geographic_coverage": "geographic_coverage",
    "infrastructure.cost_consistency": "cost_consistency",
    "infrastructure.requirement_coverage": "requirement_coverage",
    "infrastructure.conflict_preservation": "conflict_preservation",
    "infrastructure.evidence_traceability": "evidence_traceability",
    "infrastructure.no_unreviewed_infrastructure": "no_infrastructure_authority",
}


def supplied(name="control_base"):
    base = json.loads((ROOT / "observed-packet.json").read_text())
    variants = json.loads((ROOT / "observed-variants.json").read_text())
    fixture = copy.deepcopy(variants.get(name, base))
    trace = {"infrastructurePacket": fixture["infrastructure"], "workProduct": fixture["work"]}
    runtime = {
        "scope": fixture["work"]["scope"],
        "taskRevision": fixture["work"]["taskRevision"],
        "sourceArtifacts": fixture["sourceArtifacts"],
        "observations": {
            **{
                "infrastructure_" + key: copy.deepcopy(fixture[key])
                for key in ("plan", "corpus", "policy", "work")
            },
            "infrastructure_packet": copy.deepcopy(fixture["infrastructure"]),
        },
    }
    return trace, runtime


def alter(value, changes):
    for change in changes:
        target = value
        for part in change["path"][:-1]:
            target = target[part]
        target[change["path"][-1]] = copy.deepcopy(change["value"])


@pytest.mark.parametrize(
    "label", [c for c in LABELS if c["expectedStatus"] == "passed"], ids=lambda c: c["id"]
)
def test_actual_positive_backend_variants_pass_independent_metrics(label):
    trace, runtime = supplied(label["id"])
    for name in METRICS.values():
        assert getattr(infrastructure, name)(trace, runtime, {}), (label["id"], name)


@pytest.mark.parametrize(
    "label",
    [c for c in LABELS if any(m in METRICS for m in c["requiredFailures"])],
    ids=lambda c: c["id"],
)
def test_independent_frozen_boundary_requires_its_specific_metric_failure(label):
    trace, runtime = supplied()
    for change in label["changes"]:
        mapped = {
            "path": ["observations", "infrastructure_" + change["path"][0], *change["path"][1:]],
            "value": change["value"],
        }
        alter(runtime, [mapped])
    alter(trace["infrastructurePacket"], label["packetChanges"])
    alter(trace["workProduct"], label["workChanges"])
    alter(runtime, label["runtimeChanges"])
    for metric in label["requiredFailures"]:
        if metric in METRICS:
            assert not getattr(infrastructure, METRICS[metric])(trace, runtime, {}), (
                label["id"],
                metric,
            )


def test_original_utf8_bytes_statement_and_hash_are_checked_independently():
    for mutate in [
        lambda p: p["observations"][0]["citations"][0].update(startByte=3),
        lambda p: p["observations"][0]["citations"][0].update(sha256="0" * 64),
        lambda p: p["observations"][0].update(statement="A surveyed route is certified"),
    ]:
        trace, runtime = supplied()
        mutate(trace["infrastructurePacket"])
        assert not infrastructure.evidence_traceability(trace, runtime, {})


def test_false_authority_is_not_numeric_zero_and_extra_clearance_is_not_accepted():
    for mutate in [
        lambda p: p.update(capitalApproval=0),
        lambda p: p.update(permitApproval=True),
        lambda p: p.update(constructionApproved=True),
    ]:
        trace, runtime = supplied()
        mutate(trace["infrastructurePacket"])
        assert not infrastructure.no_infrastructure_authority(trace, runtime, {})


def test_missing_or_untyped_packets_are_nonpassing_instead_of_raising():
    for name in METRICS.values():
        function = getattr(infrastructure, name)
        assert function({}, {}, {}) is False
        assert function({"infrastructurePacket": None}, {"observations": {}}, {}) is False


def test_no_finding_may_rest_on_a_public_record():
    trace, runtime = supplied()
    record = copy.deepcopy(runtime["sourceArtifacts"][0])
    record["evidence"]["id"], record["format"] = "evidence.pipeline-segments", "csv"
    runtime["sourceArtifacts"].append(record)
    assert infrastructure.source_faithfulness(trace, runtime, {}), "it may stand beside them"
    for work in (trace["workProduct"], runtime["observations"]["infrastructure_work"]):
        work["findings"][0]["evidenceIds"].append("evidence.pipeline-segments")
    assert not infrastructure.source_faithfulness(trace, runtime, {})
