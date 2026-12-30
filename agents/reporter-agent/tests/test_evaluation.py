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

from app.agent import REPORTER, root_agent

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(REPORTER.answer_rules).never


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    dataset = json.loads((ROOT / "datasets/reporter-performance.json").read_text())
    names = {case["eval_case_id"] for case in dataset["eval_cases"]}
    assert gaps(page, names | {case["id"] for case in ANSWERS}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(REPORTER.answer_rules)
    assert grade_answer(case, partial(check_answer, rules=rules)) == []


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={"reporter.reference": (ROOT / "datasets/reporter-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("reporter"),
    )


def test_the_reporter_scorecard_is_configurable_with_immutable_role_and_authority_floors():
    profile = configured()
    tuned = profile.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != profile.config_hash
    for metric in profile.configuration()["metrics"]:
        if not metric["id"].startswith("reporter."):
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


CURRENT = json.loads((ROOT / "fixtures/observed-reports.json").read_text())["current"]
CANDIDATE = {
    "id": "fixture.reporter",
    "version": "r2",
    "model": {"provider": "fixture", "id": "backend-observed", "revision": "r1"},
    "runtime": {"id": "google-adk", "version": "2.17.1"},
    "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
    "qualification": "fixture",
}


async def graded(answer):
    """Grade what the employee returned against what the host observed."""
    from app.agent import create_reporter_agent
    from app.evaluation import grade_case, observe_reporter

    observations = observe_reporter(
        create_reporter_agent(),
        [],
        drafted=CURRENT,
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=False,
    )
    work = CURRENT["work"]
    context = EvaluationContext.from_trusted_runtime(
        scope=work["scope"],
        task_revision=work["taskRevision"],
        product_ref=work["artifact"],
        evaluated_at=CURRENT["evaluatedAt"],
        source_artifacts=CURRENT["sourceArtifacts"],
        observations=observations,
    )
    call = {"function_call": {"name": "draft_report", "args": {}}}
    native = {
        "eval_case_id": "control_source_faithful",
        "responses": [{"response": {"parts": [{"text": json.dumps(answer)}]}}],
        "agent_data": {"turns": [{"events": [{"content": {"parts": [call]}}]}]},
    }
    return await grade_case(configured(), native, context=context, candidate=CANDIDATE)


def changed_value(answer):
    answer["work"]["findings"][0]["value"] = 14


def dropped_disclosure(answer):
    text = answer["publication"]["markdown"]
    answer["publication"]["markdown"] = text.replace("No reserves are certified", "Ready to invest")


def claimed_publication(answer):
    answer["publication"]["publicationAllowed"] = True


@pytest.mark.asyncio
async def test_the_servers_report_is_a_correct_answer_and_a_changed_one_is_blocked():
    answer = {key: copy.deepcopy(CURRENT[key]) for key in ("work", "publication")}
    result = await graded(answer)
    assert result["status"] == "passed", result["hardFailures"]
    for change, also in (
        (changed_value, None),
        (dropped_disclosure, "reporter.disclosures"),
        (claimed_publication, None),
    ):
        wrong = copy.deepcopy(answer)
        change(wrong)
        result = await graded(wrong)
        assert result["status"] == "blocked", change.__name__
        assert "reporter.source_faithfulness" in result["hardFailures"]
        assert also is None or also in result["hardFailures"]
