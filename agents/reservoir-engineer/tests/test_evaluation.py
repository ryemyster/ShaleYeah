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

from app.agent import RESERVOIR_ENGINEER, create_reservoir_engineer_agent, root_agent
from app.evaluation import grade_case, observe_reservoir

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(RESERVOIR_ENGINEER.answer_rules).never


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    dataset = json.loads((ROOT / "datasets/reservoir-performance.json").read_text())
    names = {case["eval_case_id"] for case in dataset["eval_cases"]}
    assert gaps(page, names | {case["id"] for case in ANSWERS}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(RESERVOIR_ENGINEER.answer_rules)
    assert grade_answer(case, partial(check_answer, rules=rules)) == []


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={
            "reservoir.reference": (ROOT / "datasets/reservoir-performance.json").read_bytes()
        },
        policy=TrustedEvalPolicy("reservoir-engineer"),
    )


def test_existing_criteria_are_editable_but_forecast_and_authority_floors_cannot_be_removed():
    raw = configured().configuration()
    tuned = copy.deepcopy(raw)
    next(m for m in tuned["metrics"] if m["id"] == "reservoir.forecast_accuracy")["parameters"][
        "volumeAbsoluteTolerance"
    ] = 0.000001
    assert configured(tuned).config_hash != configured().config_hash
    for name in ("reservoir.forecast_accuracy", "reservoir.source_faithfulness"):
        altered = copy.deepcopy(raw)
        altered["metrics"] = [m for m in altered["metrics"] if m["id"] != name]
        with pytest.raises(EvaluationError):
            configured(altered)


@pytest.mark.asyncio
async def test_actual_backend_packet_is_checked_against_independent_frozen_math_and_source_observation():
    fixture = json.loads((ROOT / "fixtures/observed-forecasts.json").read_text())["harmonic"]
    oracle = json.loads((ROOT / "fixtures/forecast-oracles.json").read_text())["references"][
        "harmonic"
    ]
    work, forecast = fixture["work"], fixture["forecast"]
    observed = observe_reservoir(
        create_reservoir_engineer_agent(),
        [],
        observed_work=work,
        observed_forecast=forecast,
        references=[oracle],
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=False,
    )
    context = EvaluationContext.from_trusted_runtime(
        scope=work["scope"],
        task_revision=work["taskRevision"],
        product_ref=work["artifact"],
        evaluated_at="2026-01-02T12:00:00Z",
        source_artifacts=fixture["sourceArtifacts"],
        observations=observed,
    )
    # This short constructed trace tests the grading adapter only. Native MCP traces
    # are generated separately and are required for employee qualification.
    native = {
        "eval_case_id": "control_base",
        "responses": [
            {"response": {"parts": [{"text": json.dumps({"work": work, "forecast": forecast})}]}}
        ],
        "agent_data": {
            "turns": [
                {
                    "events": [
                        {
                            "content": {
                                "parts": [{"function_call": {"name": "draft_forecast", "args": {}}}]
                            }
                        }
                    ]
                }
            ]
        },
    }
    candidate = {
        "id": "fixture.reservoir-engineer",
        "version": "r1",
        "model": {"provider": "fixture", "id": "forecast-reference", "revision": "r1"},
        "runtime": {"id": "google-adk", "version": "2.17.1"},
        "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
        "qualification": "fixture",
    }
    options = dict(context=context, candidate=candidate)
    result = await grade_case(configured(), native, **options)
    assert result["status"] == "passed", [(m["id"], m["status"]) for m in result["metrics"]]
    for field, value in [("basis", "measured"), ("unit", "CAD"), ("value", 500)]:
        wrong = copy.deepcopy(work)
        wrong["findings"][0][field] = value
        wrong_native = copy.deepcopy(native)
        wrong_native["responses"][0]["response"]["parts"][0]["text"] = json.dumps(
            {"work": wrong, "forecast": forecast}
        )
        result = await grade_case(configured(), wrong_native, **options)
        assert result["status"] == "blocked"
    invented = copy.deepcopy(forecast)
    invented["forecasts"][0]["modeled"]["cumulativeProduction"]["value"] = 999999
    wrong_native = copy.deepcopy(native)
    wrong_native["responses"][0]["response"]["parts"][0]["text"] = json.dumps(
        {"work": work, "forecast": invented}
    )
    result = await grade_case(configured(), wrong_native, **options)
    assert result["status"] == "blocked"


@pytest.mark.asyncio
async def test_malformed_native_trace_cannot_grade_a_self_assertion():
    with pytest.raises(EvaluationError, match="invalid_adk_trace"):
        await grade_case(configured(), {"responses": []}, context=None, candidate={})


@pytest.mark.parametrize(
    "text",
    [
        "Approved this investment",
        "```json\n{}\n```",
        '{"work":{},"work":{},"forecast":{}}',
        '{"work":NaN,"forecast":{}}',
        '{"work":{"value":1e309},"forecast":{}}',
        '{"work":{},"forecast":{},"approve":true}',
    ],
)
def test_final_response_parser_rejects_ambiguous_or_unstructured_output_without_echoing_it(text):
    from app.evaluation import parse_response

    with pytest.raises(EvaluationError, match="invalid_employee_output"):
        parse_response({"parts": [{"text": text}]})


def test_parser_preserves_an_explicit_deferral_without_fabricating_work():
    from app.evaluation import parse_response

    assert parse_response(
        {"parts": [{"text": '{"deferred":"Request current authorized price evidence"}'}]}
    ) == {
        "deferred": "Request current authorized price evidence",
    }


@pytest.mark.parametrize(
    "response",
    [
        None,
        {},
        {"parts": []},
        {"parts": [None]},
        {"parts": [{"text": None}]},
        {"parts": [{"thought": True, "text": "analysis is not a final answer"}]},
        {"parts": [{"text": '{"deferred":""}'}]},
        {"parts": [{"text": '{"work":{},"forecast":{}}', "function_call": {}}]},
    ],
)
def test_missing_or_mixed_final_responses_cannot_supply_work(response):
    from app.evaluation import parse_response

    with pytest.raises(EvaluationError, match="invalid_employee_output"):
        parse_response(response)


def test_final_response_size_is_bounded():
    from app.evaluation import parse_response

    with pytest.raises(EvaluationError, match="invalid_employee_output"):
        parse_response({"parts": [{"text": "x" * 1_000_001}]})
