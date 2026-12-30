import copy
import json
from functools import partial
from pathlib import Path

import pytest
from shaleyeah_employee.rehearse import load_questions
from shaleyeah_evaluations import (
    EvaluationContext,
    EvaluationError,
    TrustedEvalPolicy,
    load_profile,
)
from shaleyeah_evaluations.answers import check_answer, load_rules
from shaleyeah_evaluations.answers.cases import grade_case as grade_answer
from shaleyeah_evaluations.answers.cases import load_cases
from shaleyeah_evaluations.responsibilities import gaps

from app.agent import QUALITY_ASSURANCE, root_agent

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(QUALITY_ASSURANCE.answer_rules).never


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    dataset = json.loads((ROOT / "datasets/qa-performance.json").read_text())
    names = {case["eval_case_id"] for case in dataset["eval_cases"]}
    assert gaps(page, names | {case["id"] for case in ANSWERS}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(QUALITY_ASSURANCE.answer_rules)
    assert grade_answer(case, partial(check_answer, rules=rules)) == []


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={"qa.reference": (ROOT / "datasets/qa-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("quality-assurance"),
    )


def test_the_qa_scorecard_is_configurable_with_immutable_role_and_authority_floors():
    profile = configured()
    tuned = profile.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != profile.config_hash
    for metric in profile.configuration()["metrics"]:
        if not metric["id"].startswith("qa."):
            continue
        altered = profile.configuration()
        altered["metrics"] = [m for m in altered["metrics"] if m["id"] != metric["id"]]
        with pytest.raises(EvaluationError):
            configured(altered)


@pytest.mark.asyncio
async def test_missing_native_output_is_never_a_pass():
    from app.evaluation import grade_case

    with pytest.raises(EvaluationError):
        await grade_case(configured(), {"responses": []}, context=None, candidate={})


FAILED = json.loads((ROOT / "fixtures/observed-dispositions.json").read_text())["failure"]
CANDIDATE = {
    "id": "fixture.qa",
    "version": "r2",
    "model": {"provider": "fixture", "id": "backend-observed", "revision": "r1"},
    "runtime": {"id": "google-adk", "version": "2.17.1"},
    "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
    "qualification": "fixture",
}


async def graded(answer):
    """Grade what the employee returned against what the host observed."""
    from app.agent import create_quality_assurance_agent
    from app.evaluation import grade_case, observe_qa

    observations = observe_qa(
        create_quality_assurance_agent(),
        [],
        drafted=FAILED,
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=False,
    )
    work = FAILED["work"]
    context = EvaluationContext.from_trusted_runtime(
        scope=work["scope"],
        task_revision=work["taskRevision"],
        product_ref=work["artifact"],
        evaluated_at=FAILED["evaluatedAt"],
        source_artifacts=FAILED["sourceArtifacts"],
        observations=observations,
    )
    call = {"function_call": {"name": "draft_disposition", "args": {}}}
    native = {
        "eval_case_id": "edge_critical_failure",
        "responses": [{"response": {"parts": [{"text": json.dumps(answer)}]}}],
        "agent_data": {"turns": [{"events": [{"content": {"parts": [call]}}]}]},
    }
    return await grade_case(configured(), native, context=context, candidate=CANDIDATE)


@pytest.mark.asyncio
async def test_an_observed_failure_is_a_correct_answer_and_an_invented_pass_is_blocked():
    answer = {key: copy.deepcopy(FAILED[key]) for key in ("work", "disposition")}
    result = await graded(answer)
    assert result["status"] == "passed", result["hardFailures"]
    answer["disposition"]["observedReport"]["summary"]["status"] = "PASS"
    result = await graded(answer)
    assert result["status"] == "blocked"
    assert "qa.observed_faithfulness" in result["hardFailures"]
