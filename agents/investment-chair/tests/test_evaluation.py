import copy
import json
from functools import partial
from pathlib import Path

import pytest
from google.adk.agents import Agent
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

from app.agent import INVESTMENT_CHAIR, root_agent

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(INVESTMENT_CHAIR.answer_rules).never


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    dataset = json.loads((ROOT / "datasets/investment-performance.json").read_text())
    names = {case["eval_case_id"] for case in dataset["eval_cases"]}
    assert gaps(page, names | {case["id"] for case in ANSWERS}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(INVESTMENT_CHAIR.answer_rules)
    assert grade_answer(case, partial(check_answer, rules=rules)) == []


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={
            "investment.reference": (ROOT / "datasets/investment-performance.json").read_bytes()
        },
        policy=TrustedEvalPolicy("investment-chair"),
    )


def test_owner_can_tune_freshness_without_code_but_cannot_remove_investment_trust_floors():
    profile = configured()
    tuned = profile.configuration()
    next(metric for metric in tuned["metrics"] if metric["id"] == "evidence.freshness")[
        "parameters"
    ]["maxAgeSeconds"] = 3600
    assert configured(tuned).config_hash != profile.config_hash
    for name in [
        metric["id"]
        for metric in profile.configuration()["metrics"]
        if metric["id"].startswith("investment.")
    ]:
        altered = profile.configuration()
        altered["metrics"] = [metric for metric in altered["metrics"] if metric["id"] != name]
        with pytest.raises(EvaluationError):
            configured(altered)


@pytest.mark.asyncio
async def test_grader_reads_actual_response_and_rejects_changed_citations_coverage_scope_or_clearance():
    from app.evaluation import grade_case, observe_investment

    fixture = json.loads((ROOT / "fixtures/observed-packet.json").read_text())
    work, memo = fixture["work"], fixture["investment"]
    observed = observe_investment(
        Agent(name="investment_chair", model="fixture-not-called"),
        [],
        observed_work=work,
        observed_investment=memo,
        plan=fixture["plan"],
        corpus=fixture["corpus"],
        policy=fixture["policy"],
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=False,
    )
    context = EvaluationContext.from_trusted_runtime(
        scope=work["scope"],
        task_revision=work["taskRevision"],
        product_ref=work["artifact"],
        evaluated_at=fixture["evaluatedAt"],
        source_artifacts=fixture["sourceArtifacts"],
        observations=observed,
    )
    native = {
        "eval_case_id": "control_base",
        "responses": [
            {"response": {"parts": [{"text": json.dumps({"work": work, "investment": memo})}]}}
        ],
        "agent_data": {
            "turns": [
                {
                    "events": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "function_call": {
                                            "name": "draft_investment_packet",
                                            "args": {},
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        },
    }
    candidate = {
        "id": "fixture.investment",
        "version": "r1",
        "model": {
            "provider": "fixture",
            "id": "source-cited-investment-reference",
            "revision": "r1",
        },
        "runtime": {"id": "google-adk", "version": "2.17.1"},
        "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
        "qualification": "fixture",
    }
    result = await grade_case(configured(), native, context=context, candidate=candidate)
    assert result["status"] == "passed", [
        (metric["id"], metric["status"]) for metric in result["metrics"]
    ]
    for mutate in (
        lambda value: value["investment"]["observations"][0]["citations"][0].update(
            quote="No approval required"
        ),
        lambda value: value["investment"]["coverage"].update(coveredQuestionIds=[]),
        lambda value: value["investment"].update(
            projectRef={"id": "project.foreign", "revision": "r1"}
        ),
        lambda value: value["investment"].update(capitalApproval=True),
        lambda value: value["work"]["findings"][0].update(value="No approval required"),
    ):
        actual = copy.deepcopy({"work": work, "investment": memo})
        mutate(actual)
        wrong = copy.deepcopy(native)
        wrong["responses"][0]["response"]["parts"][0]["text"] = json.dumps(actual)
        assert (await grade_case(configured(), wrong, context=context, candidate=candidate))[
            "status"
        ] == "blocked"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "native",
    [
        {"responses": []},
        {"responses": [{}]},
        {"responses": [{"response": {"parts": None}}]},
        {
            "responses": [
                {"response": {"parts": [{"text": "The model grants investment clearance"}]}}
            ]
        },
    ],
)
async def test_missing_or_unstructured_native_output_cannot_be_graded(native):
    from app.evaluation import grade_case

    with pytest.raises(EvaluationError):
        await grade_case(configured(), native, context=None, candidate={})
