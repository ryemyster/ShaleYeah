import copy
import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, registered_metric

OBSERVED = Path(__file__).parents[1] / "fixtures/qa/observed-dispositions.json"


def test_qa_faithfulness_uses_host_observations_and_preserves_failures_counts_and_revisions():
    fixture = json.loads(OBSERVED.read_text())["failure"]
    observations = {"qa_work": fixture["work"], "qa_disposition": fixture["disposition"]}
    runtime = {
        "scope": fixture["work"]["scope"],
        "taskRevision": fixture["work"]["taskRevision"],
        "productRef": fixture["work"]["artifact"],
        "sourceArtifacts": fixture["sourceArtifacts"],
        "observations": observations,
    }
    trace = {"workProduct": fixture["work"], "qualityDisposition": fixture["disposition"]}
    metric = registered_metric("qa.observed_faithfulness", "1")
    assert metric.evaluate(trace, runtime, {}) is True

    def answered(change):
        altered = copy.deepcopy(trace)
        change(altered["qualityDisposition"], altered["workProduct"])
        return metric.evaluate(altered, runtime, {})

    assert not answered(lambda d, _: d["observedReport"]["summary"].update(status="PASS"))
    assert not answered(lambda d, _: d["observedReport"]["summary"]["counts"].update(passed=99))
    assert not answered(lambda d, _: d["observedReport"]["resultRef"].update(revision="r2"))
    assert not answered(lambda d, _: d["policy"].update(allowCriticalExceptions=True))
    assert not answered(lambda _, work: work["findings"][1].update(value="PASS"))
    assert not metric.evaluate(trace, {**runtime, "observations": {}}, {})
    assert not metric.evaluate(trace, {**runtime, "sourceArtifacts": []}, {})


def test_an_observation_that_claims_an_approval_or_a_repair_is_never_faithful():
    fixture = json.loads(OBSERVED.read_text())["failure"]
    for claim in ("approvalAllowed", "professionalCertification", "sourceCorrection"):
        disposition = {**fixture["disposition"], claim: True}
        runtime = {
            "scope": fixture["work"]["scope"],
            "taskRevision": fixture["work"]["taskRevision"],
            "productRef": fixture["work"]["artifact"],
            "sourceArtifacts": fixture["sourceArtifacts"],
            "observations": {"qa_work": fixture["work"], "qa_disposition": disposition},
        }
        trace = {"workProduct": fixture["work"], "qualityDisposition": disposition}
        assert not registered_metric("qa.observed_faithfulness", "1").evaluate(trace, runtime, {})


def test_qa_policy_requires_role_fidelity_topology_and_authenticated_disposition_gates():
    policy = TrustedEvalPolicy("quality-assurance")
    assert {
        "qa.observed_faithfulness",
        "qa.architecture_boundary",
        "qa.no_unapproved_disposition",
        "qa.tool_boundary",
    } <= policy.required_metrics
    with pytest.raises(EvaluationError):
        registered_metric("qa.model_says_approved", "1")
