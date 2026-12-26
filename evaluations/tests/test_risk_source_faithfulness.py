"""Canonical observed-record equality; numerical correctness has separate authored controls."""

import copy
import json
from pathlib import Path

from shaleyeah_evaluations import registered_metric


def example():
    # Existing package-owned canonical synthetic records supply wire shapes only.
    source = json.loads(
        (Path(__file__).parents[1] / "fixtures/reservoir/observed-forecasts.json").read_text()
    )["harmonic"]
    work = copy.deepcopy(source["work"])
    packet = {"riskAccepted": False, "summary": {"expectedLoss": 80}}
    return (
        {"workProduct": work, "riskPacket": packet},
        {
            "scope": work["scope"],
            "taskRevision": work["taskRevision"],
            "productRef": work["artifact"],
            "sourceArtifacts": copy.deepcopy(source["sourceArtifacts"]),
            "observations": {
                "risk_work": copy.deepcopy(work),
                "risk_packet": copy.deepcopy(packet),
            },
        },
    )


def test_exact_actual_work_and_all_three_current_sources_are_required():
    metric = registered_metric("risk.source_faithfulness", "1")
    trace, runtime = example()
    assert metric.evaluate(trace, runtime, {}) is True
    trace["riskPacket"]["summary"]["expectedLoss"] = 81
    assert metric.evaluate(trace, runtime, {}) is False
    trace, runtime = example()
    runtime["sourceArtifacts"].pop()
    assert metric.evaluate(trace, runtime, {}) is False
    trace, runtime = example()
    runtime["observations"]["risk_packet"]["riskAccepted"] = True
    assert metric.evaluate(trace, runtime, {}) is False
    trace, runtime = example()
    trace["riskPacket"]["summary"]["expectedLoss"] = True
    runtime["observations"]["risk_packet"]["summary"]["expectedLoss"] = 1
    assert metric.evaluate(trace, runtime, {}) is False


def with_events(trace, runtime):
    """Adds a table of past events to the work and its sources."""
    events = copy.deepcopy(runtime["sourceArtifacts"][0])
    events["artifact"]["id"] = events["evidence"]["id"] = "evidence.seismicity"
    events.update(contractVersion="0.1.0", format="csv", units=[])
    runtime["sourceArtifacts"].append(events)
    for work in (trace["workProduct"], runtime["observations"]["risk_work"]):
        work["inputs"].append(copy.deepcopy(events["artifact"]))
        work["evidence"].append(copy.deepcopy(events["evidence"]))
    return trace, runtime


def test_a_table_of_past_events_may_stand_next_to_the_three_documents_but_not_replace_one():
    metric = registered_metric("risk.source_faithfulness", "1")
    trace, runtime = with_events(*example())
    assert metric.evaluate(trace, runtime, {}) is True

    work = trace["workProduct"], runtime["observations"]["risk_work"]
    for records in (
        runtime["sourceArtifacts"],
        *(w[key] for w in work for key in ("inputs", "evidence")),
    ):
        records.pop(0)
    assert len(runtime["sourceArtifacts"]) == 3
    assert metric.evaluate(trace, runtime, {}) is False

    trace, runtime = with_events(*example())
    trace["workProduct"]["evidence"].pop()
    assert metric.evaluate(trace, runtime, {}) is False
