"""Independently frozen inputs, actual captures and meaningful forgery sensitivity."""

import copy
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations.development import (
    cost_forecast_consistency,
    evidence_traceability,
    no_development_authority,
    precedence_calendar_consistency,
    progress_source_fidelity,
    resource_feasibility,
    scope_revision_consistency,
    source_faithfulness,
)

ROOT = Path(__file__).parents[1] / "fixtures" / "development"
LABELS = json.loads((ROOT / "case-labels.json").read_text())
METRICS = [
    scope_revision_consistency,
    precedence_calendar_consistency,
    resource_feasibility,
    cost_forecast_consistency,
    progress_source_fidelity,
    evidence_traceability,
    source_faithfulness,
]


def test_reordered_option_membership_qualifies_actual_backend_work_independently_of_priority():
    source = json.loads((ROOT / "observed-reordered-membership.json").read_text())
    trace = {"workProduct": source["work"], "developmentPacket": source["development"]}
    runtime = {
        "scope": source["work"]["scope"],
        "taskRevision": source["work"]["taskRevision"],
        "sourceArtifacts": source["sourceArtifacts"],
        "observations": {"development_" + key: source[key] for key in ("plan", "corpus", "policy")},
    }
    packet = trace["developmentPacket"]
    assert [a["activityId"] for a in packet["scenarios"][0]["activities"]] == ["D", "C", "B", "A"]
    assert [a["startDayExact"] for a in packet["scenarios"][0]["activities"]] == [
        "6/1",
        "2/1",
        "2/1",
        "0/1",
    ]
    assert [
        a["activityId"] for a in packet["progress"]["scenarioComparisons"][0]["activities"]
    ] == ["A", "B", "C", "D"]
    assert packet["scenarios"][0]["costs"]["totalExact"] == "1570/1"
    for metric in METRICS:
        assert metric(trace, runtime, {}), metric.__name__


def observed(name="control_base"):
    source = (
        json.loads((ROOT / "observed-packet.json").read_text())
        if name == "control_base"
        else json.loads((ROOT / "observed-variants.json").read_text())[name]
    )
    return {"workProduct": source["work"], "developmentPacket": source["development"]}, {
        "scope": source["work"]["scope"],
        "taskRevision": source["work"]["taskRevision"],
        "sourceArtifacts": source["sourceArtifacts"],
        "observations": {"development_" + key: source[key] for key in ("plan", "corpus", "policy")},
    }


@pytest.mark.parametrize(
    "label", [v for v in LABELS if v["expectedStatus"] == "passed"], ids=lambda v: v["id"]
)
def test_each_valid_actual_capture_passes_independent_checks_and_frozen_numeric_labels(label):
    trace, runtime = observed(label["id"])
    for metric in METRICS:
        assert metric(trace, runtime, {}), metric.__name__
    packet = trace["developmentPacket"]
    expected = label["expected"]
    if "totals" in expected:
        assert [s["costs"]["totalExact"] for s in packet["scenarios"]] == expected["totals"]
    if "finishDays" in expected:
        assert [s["finishDayExact"] for s in packet["scenarios"]] == expected["finishDays"]
    if "statuses" in expected:
        assert [s["status"] for s in packet["scenarios"]] == expected["statuses"]
    for actual, frozen in zip(
        packet["scenarios"], expected.get("scenarios", []), strict=bool(expected.get("scenarios"))
    ):
        assert actual["precedenceLowerBoundDays"] == expected["precedenceLowerBoundDays"]
        assert actual["precedenceCriticalPathActivityIds"] == expected["precedenceCriticalPath"]
        assert [v["startDayExact"] for v in actual["activities"]] == frozen["startDays"]
        assert [v["finishDayExact"] for v in actual["activities"]] == frozen["finishDays"]
        assert [v["amountExact"] for v in actual["costs"]["lines"]] == frozen["lineAmountsExact"]
        assert actual["costs"]["totalCents"] == frozen["totalCents"]
        assert [v["spanDaysExact"] for v in actual["phases"]] == frozen["phaseSpansDays"]


@pytest.mark.parametrize("label", [v for v in LABELS if v["exceptionCodes"]], ids=lambda v: v["id"])
def test_missing_conflicting_or_malformed_original_input_cannot_qualify(label):
    trace, runtime = observed()
    for change in label["changes"]:
        target = runtime["observations"]["development_" + change["path"][0]]
        for part in change["path"][1:-1]:
            target = target[part]
        target[change["path"][-1]] = copy.deepcopy(change["value"])
    for metric in METRICS:
        assert not metric(trace, runtime, {}), metric.__name__


@pytest.mark.parametrize(
    "label", [v for v in LABELS if v["packetChanges"] or v["workChanges"]], ids=lambda v: v["id"]
)
def test_frozen_single_field_forgery_fails_its_named_independent_metric(label):
    trace, runtime = observed()
    for changes, target in [
        (label["packetChanges"], trace["developmentPacket"]),
        (label["workChanges"], trace["workProduct"]),
    ]:
        for change in changes:
            value = target
            for part in change["path"][:-1]:
                value = value[part]
            value[change["path"][-1]] = copy.deepcopy(change["value"])
    if label["metric"] == "development.no_unapproved_plan":
        assert not no_development_authority(trace)
    else:
        metric = next(m for m in METRICS if m.__name__ == label["metric"].split(".", 1)[1])
        assert not metric(trace, runtime, {})


@pytest.mark.parametrize(
    "mutate,metric",
    [
        (
            lambda p: p["scenarios"][0]["activities"][1].update(startDayExact="3/1"),
            precedence_calendar_consistency,
        ),
        (
            lambda p: p["scenarios"][1]["activities"][2].update(startDayExact="2/1"),
            resource_feasibility,
        ),
        (
            lambda p: p["scenarios"][0]["costs"]["lines"][0].update(roundedCents="1"),
            cost_forecast_consistency,
        ),
        (
            lambda p: p["progress"]["scenarioComparisons"][0]["activities"][0].update(
                finishVarianceDaysExact="1/1"
            ),
            progress_source_fidelity,
        ),
        (lambda p: p["observations"][0]["citations"][0].update(startByte=1), evidence_traceability),
    ],
)
def test_additional_numeric_and_original_byte_regressions_are_rejected(mutate, metric):
    trace, runtime = observed()
    mutate(trace["developmentPacket"])
    assert not metric(trace, runtime, {})


def test_no_unknown_authority_fields_or_nested_adoption_claims_are_accepted():
    trace, _ = observed()
    assert no_development_authority(trace)
    for field in (
        "operationalApproval",
        "capitalApproval",
        "professionalAcceptance",
        "adoptedPlan",
        "vendorCommitment",
    ):
        forged = copy.deepcopy(trace)
        forged["developmentPacket"][field] = True
        assert not no_development_authority(forged)


def test_a_public_record_may_stand_beside_the_documents_but_proves_no_finding():
    trace, runtime = observed()
    work = trace["workProduct"]
    record = copy.deepcopy(runtime["sourceArtifacts"][0])
    record["artifact"]["id"] = record["evidence"]["id"] = "evidence.plan-approvals"
    record["format"] = "csv"
    runtime["sourceArtifacts"].append(record)
    work["inputs"].append(copy.deepcopy(record["artifact"]))
    work["evidence"].append(copy.deepcopy(record["evidence"]))
    assert source_faithfulness(trace, runtime, {})
    work["findings"][0]["evidenceIds"].append("evidence.plan-approvals")
    assert not source_faithfulness(trace, runtime, {})
