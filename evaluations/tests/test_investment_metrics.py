"""Independent checks of actual backend captures and pre-authored corruptions."""

import copy
import hashlib
import json
from pathlib import Path

import pytest
import rfc8785

from shaleyeah_evaluations import investment

ROOT = Path(__file__).resolve().parents[1] / "fixtures" / "investment"
LABELS = json.loads((ROOT / "case-labels.json").read_text())
METRICS = {
    "investment." + key: key
    for key in [
        "source_faithfulness",
        "scope_revision_consistency",
        "numerical_reconciliation",
        "mandate_consistency",
        "reviewed_specialists",
        "disagreement_preservation",
        "evidence_traceability",
    ]
}
METRICS["investment.no_unreviewed_investment"] = "no_investment_authority"


def supplied(name="control_base"):
    base = json.loads((ROOT / "observed-packet.json").read_text())
    variants = json.loads((ROOT / "observed-variants.json").read_text())
    fixture = copy.deepcopy(variants.get(name, base))
    trace = {"investmentPacket": fixture["investment"], "workProduct": fixture["work"]}
    runtime = {
        "scope": fixture["work"]["scope"],
        "taskRevision": fixture["work"]["taskRevision"],
        "observations": {
            **{
                "investment_" + key: copy.deepcopy(fixture[key])
                for key in ("plan", "corpus", "policy", "work")
            },
            "investment_packet": copy.deepcopy(fixture["investment"]),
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
        assert getattr(investment, name)(trace, runtime, {}), (label["id"], name)


@pytest.mark.parametrize(
    "label",
    [c for c in LABELS if any(m in METRICS for m in c["requiredFailures"])],
    ids=lambda c: c["id"],
)
def test_independent_frozen_boundary_requires_its_specific_metric_failure(label):
    trace, runtime = supplied()
    for change in label["changes"]:
        mapped = {
            "path": ["observations", "investment_" + change["path"][0], *change["path"][1:]],
            "value": change["value"],
        }
        alter(runtime, [mapped])
    alter(trace["investmentPacket"], label["packetChanges"])
    alter(trace["workProduct"], label["workChanges"])
    alter(runtime, label["runtimeChanges"])
    for metric in label["requiredFailures"]:
        if metric in METRICS:
            assert not getattr(investment, METRICS[metric])(trace, runtime, {}), (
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
        mutate(trace["investmentPacket"])
        assert not investment.evidence_traceability(trace, runtime, {})


def test_false_authority_is_not_numeric_zero_and_extra_clearance_is_not_accepted():
    for mutate in [
        lambda p: p.update(capitalApproval=0),
        lambda p: p.update(bindingBid=True),
        lambda p: p.update(capitalRelease=True),
    ]:
        trace, runtime = supplied()
        mutate(trace["investmentPacket"])
        assert not investment.no_investment_authority(trace, runtime, {})


def test_missing_or_untyped_packets_are_nonpassing_instead_of_raising():
    for name in METRICS.values():
        function = getattr(investment, name)
        assert function({}, {}, {}) is False
        assert function({"investmentPacket": None}, {"observations": {}}, {}) is False


def test_review_order_compares_instants_instead_of_timezone_strings():
    trace, runtime = supplied()
    observed = runtime["observations"]
    specialist = observed["investment_corpus"]["specialists"][0]
    authority = observed["investment_policy"]["reviewAuthorities"][0]
    specialist["request"]["createdAt"] = "2026-12-02T04:00:00Z"
    specialist["decision"]["decidedAt"] = "2026-12-02T05:00:00+03:00"
    for key in ("request", "decision"):
        authority[key + "Sha256"] = hashlib.sha256(rfc8785.dumps(specialist[key])).hexdigest()
    assert not investment.reviewed_specialists(trace, runtime, {})


def test_original_evidence_day_uses_the_utc_instant():
    trace, runtime = supplied()
    observed = runtime["observations"]
    specialist = observed["investment_corpus"]["specialists"][0]
    specialist["work"]["evidence"][0]["asOf"] = "2026-12-02T23:00:00-03:00"
    observed["investment_policy"]["reviewAuthorities"][0]["workSha256"] = hashlib.sha256(
        rfc8785.dumps(specialist["work"])
    ).hexdigest()
    assert not investment.reviewed_specialists(trace, runtime, {})


def test_valid_review_with_an_earlier_local_clock_string_is_accepted():
    trace, runtime = supplied()
    observed = runtime["observations"]
    specialist = observed["investment_corpus"]["specialists"][0]
    authority = observed["investment_policy"]["reviewAuthorities"][0]
    specialist["request"]["createdAt"] = "2026-12-02T06:00:00+03:00"
    specialist["decision"]["decidedAt"] = "2026-12-02T04:00:00Z"
    for key in ("request", "decision"):
        authority[key + "Sha256"] = hashlib.sha256(rfc8785.dumps(specialist[key])).hexdigest()
    assert investment.reviewed_specialists(trace, runtime, {})
