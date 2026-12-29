"""Every role grades what its employee returned, in the same way."""

import asyncio
import json

import pytest

from shaleyeah_evaluations import EvaluationError, runner

WORK, PACKET = {"kind": "work-product"}, {"status": "blocked"}


def native(text, **changes):
    response = {"parts": [{"text": text}]}
    return {"eval_case_id": "case.one", "responses": [{"response": response}], **changes}


@pytest.fixture
def graded(monkeypatch):
    """Grade a native case, and see the trace that the metrics get."""
    seen = []

    async def run_case(**arguments):
        seen.append(arguments)
        return {"status": "passed"}

    monkeypatch.setattr(runner, "run_case", run_case)
    grade = runner.answer_grader("title", "titlePacket")

    def run(case):
        asyncio.run(grade("profile", case, context="context", candidate="candidate"))
        return seen[-1]

    return run


def test_the_trace_holds_the_returned_work_and_the_part_of_the_role(graded):
    text = json.dumps({"work": WORK, "title": PACKET})
    case = native(text, agent_data={"turns": []})
    arguments = graded(case)
    assert arguments["trace"] == {
        "eval_case_id": "case.one",
        "response": {"parts": [{"text": text}]},
        "agent_data": {"turns": []},
        "workProduct": WORK,
        "titlePacket": PACKET,
    }
    assert (arguments["profile"], arguments["context"]) == ("profile", "context")
    assert (arguments["candidate"], arguments["judge"]) == ("candidate", None)


def test_an_employee_that_defers_returned_no_work(graded):
    trace = graded(native('{"deferred": "A source is missing"}'))["trace"]
    assert trace["workProduct"] is trace["titlePacket"] is None


@pytest.mark.parametrize(
    ("case", "code"),
    [
        (native('{"work": {}, "legal": {}}'), "invalid_employee_output"),
        (native("not JSON"), "invalid_employee_output"),
        ({"responses": []}, "invalid_adk_trace"),
        ({**native("{}"), "responses": native("{}")["responses"] * 2}, "invalid_adk_trace"),
        ({"eval_case_id": "case.one"}, "invalid_adk_trace"),
        ({"responses": [{"response": {"parts": "text"}}]}, "invalid_adk_trace"),
    ],
)
def test_an_answer_that_is_none_is_never_graded(graded, case, code):
    with pytest.raises(EvaluationError, match=code):
        graded(case)
