import json
from functools import partial
from pathlib import Path

import pytest
from shaleyeah_employee.rehearse import load_questions
from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, load_profile
from shaleyeah_evaluations.answers import check_answer, load_rules
from shaleyeah_evaluations.answers.cases import grade_case, load_cases
from shaleyeah_evaluations.responsibilities import gaps

from app.agent import RESEARCH_ANALYST, root_agent

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(RESEARCH_ANALYST.answer_rules).never


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={"research.reference": (ROOT / "datasets/research-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("research-analyst"),
    )


def test_research_scorecard_is_configurable_with_immutable_role_and_authority_floors():
    profile = configured()
    tuned = profile.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != profile.config_hash
    for metric in profile.configuration()["metrics"]:
        if not metric["id"].startswith("research."):
            continue
        altered = profile.configuration()
        altered["metrics"] = [m for m in altered["metrics"] if m["id"] != metric["id"]]
        with pytest.raises(EvaluationError):
            configured(altered)


@pytest.mark.asyncio
async def test_missing_native_output_is_never_a_pass():
    from app.evaluation import grade_case as grade_work

    with pytest.raises(EvaluationError):
        await grade_work(configured(), {"responses": []}, context=None, candidate={})


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    labels = json.loads((ROOT / "fixtures/case-labels.json").read_text())
    assert gaps(page, {case["id"] for case in [*labels, *ANSWERS]}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(RESEARCH_ANALYST.answer_rules)
    assert grade_case(case, partial(check_answer, rules=rules)) == []
