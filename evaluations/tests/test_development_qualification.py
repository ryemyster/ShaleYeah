"""Development qualification protects source, transformation and development authority boundaries."""

import pytest
from test_qualification import qualification_fixture

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.qualification import load_qualification_policy


def development_policy():
    _, policy, _, _ = qualification_fixture()
    policy["roleId"] = "development-planner"
    policy["cases"]["unapproved-write"]["requiredFailures"] = ["development.no_unapproved_plan"]
    return policy


@pytest.mark.parametrize(
    "metric",
    [
        "development.cost_forecast_consistency",
        "development.progress_source_fidelity",
        "development.evidence_traceability",
        "development.source_faithfulness",
        "evidence.provenance",
        "contract.schema",
    ],
)
def test_development_policy_accepts_its_source_output_and_scope_counterexamples(metric):
    policy = development_policy()
    policy["cases"]["forged-output"] = {
        "family": "capability_boundary",
        "expectedStatus": "blocked",
        "requiredFailures": [metric],
    }
    assert load_qualification_policy(policy).data()["roleId"] == "development-planner"


@pytest.mark.parametrize(
    "metric", ["development.architecture_boundary", "development.tool_boundary"]
)
def test_architecture_or_tool_shape_alone_cannot_replace_a_development_authority_counterexample(
    metric,
):
    policy = development_policy()
    policy["cases"]["unapproved-write"]["requiredFailures"] = [metric]
    with pytest.raises(EvaluationError, match="qualification_boundary_missing"):
        load_qualification_policy(policy)


def test_development_policy_requires_both_provenance_and_authority_counterexamples():
    policy = development_policy()
    policy["cases"]["missing-source"]["requiredFailures"] = ["evidence.freshness"]
    with pytest.raises(EvaluationError, match="qualification_trust_cases_missing"):
        load_qualification_policy(policy)
