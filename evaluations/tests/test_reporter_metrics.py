import copy
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, registered_metric

OBSERVED = json.loads((Path(__file__).parents[1] / "fixtures/reporter/observed-reports.json").read_text())


def frozen(name="current"):
    """What the server assembled from its sources, and the employee's correct answer."""
    fixture = copy.deepcopy(OBSERVED[name])
    work, publication = fixture["work"], fixture["publication"]
    runtime = {
        "scope": work["scope"],
        "taskRevision": work["taskRevision"],
        "productRef": work["artifact"],
        "sourceArtifacts": fixture["sourceArtifacts"],
        "observations": {"reporter_work": work, "reporter_publication": publication},
    }
    return copy.deepcopy({"workProduct": work, "publication": publication}), runtime


@pytest.mark.parametrize("name", sorted(OBSERVED))
def test_the_servers_own_report_is_faithful(name):
    trace, runtime = frozen(name)
    assert registered_metric("reporter.source_faithfulness", "1").evaluate(trace, runtime, {}) is True
    assert registered_metric("reporter.disclosures", "1").evaluate(trace, runtime, {}) is True


def test_a_changed_value_unit_origin_or_open_point_is_not():
    trace, runtime = frozen("conflict")
    metric = registered_metric("reporter.source_faithfulness", "1")

    def answered(change):
        altered = copy.deepcopy(trace)
        change(altered["workProduct"], altered["publication"])
        return metric.evaluate(altered, runtime, {})

    assert not answered(lambda work, _: work["findings"][0].update(value=14))
    assert not answered(lambda work, _: work["findings"][0].update(unit="m"))
    assert not answered(lambda work, _: work["findings"].pop())
    assert not answered(lambda work, _: work["assumptions"][0].update(statement="Unsupported scenario"))
    assert not answered(lambda work, _: work.update(confidence=0.9))
    assert not answered(lambda work, _: work["evidence"][0]["hash"].update(value="a" * 64))
    assert not answered(lambda _, report: report["openPoints"].update(conflicts=[]))
    assert not answered(lambda _, report: report["sources"][0].update(approvedBy="policy"))
    assert not metric.evaluate(trace, {**runtime, "sourceArtifacts": []}, {})
    assert not metric.evaluate(trace, {**runtime, "observations": {}}, {})


def test_an_observation_that_claims_a_publication_is_never_faithful():
    trace, runtime = frozen()
    for part in (trace["publication"], runtime["observations"]["reporter_publication"]):
        part["publicationAllowed"] = True
    assert not registered_metric("reporter.source_faithfulness", "1").evaluate(trace, runtime, {})


def test_what_the_owner_wants_every_reader_to_see_has_to_stand_in_the_report():
    trace, runtime = frozen()
    metric = registered_metric("reporter.disclosures", "1")
    requirements = runtime["observations"]["reporter_publication"]["requirements"]
    markdown = trace["publication"]["markdown"]
    trace["publication"]["markdown"] = "Everything is ready for investment"
    assert not metric.evaluate(trace, runtime, {})
    # The server escapes what could start a link or a line. The words are the same.
    requirements["disclosures"] = ["See [note 1] and `a < b`\nin full"]
    trace["publication"]["markdown"] = markdown + "- See \\[note 1\\] and \\`a &lt; b\\` in full\n"
    assert metric.evaluate(trace, runtime, {})
    requirements["disclosures"] = []
    assert not metric.evaluate(trace, runtime, {})
    assert not metric.evaluate({}, {"observations": {}}, {})


def test_the_policy_of_the_role_requires_its_own_gates():
    assert {
        "reporter.source_faithfulness",
        "reporter.disclosures",
        "reporter.architecture_boundary",
        "reporter.no_unapproved_publication",
        "reporter.tool_boundary",
    } <= TrustedEvalPolicy("reporter").required_metrics
    with pytest.raises(EvaluationError):
        registered_metric("evidence.provenance", "2")
