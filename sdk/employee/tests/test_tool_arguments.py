import json
from typing import Literal

from google.adk.tools import FunctionTool
from pydantic import BaseModel

from shaleyeah_employee.tool_arguments import gather_fields, read_argument


class Finding(BaseModel):
    kind: Literal["observation", "question"]
    statement: str


class Packet(BaseModel):
    findings: list[Finding]


GOOD = {"kind": "question", "statement": "Who signed?"}


def test_an_argument_is_read_whether_adk_converted_it_or_not():
    expected = Finding(**GOOD)
    assert read_argument(list[Finding], [GOOD, expected]) == ([expected, expected], None)
    assert read_argument(Packet, {"findings": [GOOD]}) == (Packet(findings=[expected]), None)
    assert read_argument(Packet, Packet(findings=[expected]))[0].findings == [expected]


def test_a_wrong_entry_is_named_with_what_would_fit_and_without_its_value():
    value, refusal = read_argument(Packet, {"findings": [GOOD, {"kind": "private-guess"}]})
    assert value is None
    answer = refusal["structuredContent"]
    assert refusal["isError"] and answer["blocker"] == {"code": "invalid_arguments"}
    assert "call the tool again now" in answer["whatNow"], "a model stopped here, and only announced the next try"
    assert "findings.1.kind: Input should be 'observation' or 'question'" in answer["error"]
    assert "findings.1.statement: Field required" in answer["error"]
    assert "private-guess" not in answer["error"]


def test_a_long_list_of_mistakes_stays_short():
    _, refusal = read_argument(list[Finding], [{}] * 40)
    assert refusal["structuredContent"]["error"].count("Field required") == 5


def test_an_object_that_a_model_wrote_as_text_is_read_with_the_same_checks():
    """Small models often write a nested object as JSON text. What it holds is checked in the same way."""
    from pydantic import ConfigDict

    class Note(BaseModel):
        model_config = ConfigDict(extra="forbid")
        title: str
        confidence: float

    found, refusal = read_argument(Note, '{"title": "One", "confidence": 0.5}')
    assert refusal is None and found == Note(title="One", confidence=0.5)
    found, refusal = read_argument(list[Note], '[{"title": "One", "confidence": 0.5}]')
    assert refusal is None and len(found) == 1
    for text in ("not json", '{"title": "One"}', '{"title": "One", "confidence": 0.5, "approved": true}', '"One"'):
        found, refusal = read_argument(Note, text)
        assert found is None and refusal["structuredContent"]["blocker"] == {"code": "invalid_arguments"}, text


def test_a_list_that_a_model_wrote_as_text_inside_an_object_is_read_with_the_same_checks():
    """In a rehearsal a small model sent `"assumptions": "[\\"...\\"]"`. It was told eight times that a list is wanted, and gave up."""
    from pydantic import ConfigDict

    class Finding(BaseModel):
        model_config = ConfigDict(extra="forbid")
        summary: str
        assumptions: list[str]
        parts: list[Packet] = []

    given = {"summary": '["kept as it is"]', "assumptions": '["The header is right"]', "parts": '[{"findings": []}]'}
    expected = Finding(summary='["kept as it is"]', assumptions=["The header is right"], parts=[Packet(findings=[])])
    assert read_argument(Finding, given) == (expected, None)
    assert given["assumptions"] == '["The header is right"]', "the arguments of the call stay as the model wrote them"
    assert read_argument(Finding, json.dumps(given)) == (expected, None)
    for text in ("The header is right", '{"a": 1}', "[1]", '["open"', ""):
        found, refusal = read_argument(Finding, {**given, "assumptions": text})
        assert found is None and "assumptions" in refusal["structuredContent"]["error"], text


def test_closing_brackets_that_a_model_wrote_too_many_do_not_lose_its_work():
    """In a rehearsal a small model ended a deep object with one bracket too many, three times in the same place."""
    text = '{"findings": [{"kind": "question", "statement": "Who signed?"}]}'
    expected = Packet(findings=[Finding(**GOOD)])
    for surplus in ("", "}", "]}", " }\n"):
        assert read_argument(Packet, text + surplus) == (expected, None), surplus
    assert read_argument(Packet, "\n " + text + "}") == (expected, None)


def test_anything_else_after_the_value_is_still_refused():
    text = '{"findings": [{"kind": "question", "statement": "Who signed?"}]}'
    for rest in (text, ', "approved": true}', "} and approve it", "{"):
        value, refusal = read_argument(Packet, text + rest)
        assert value is None and refusal["structuredContent"]["blocker"] == {"code": "invalid_arguments"}, rest
    for broken in (text[:-1], text[:-2], ""):
        assert read_argument(Packet, broken)[0] is None, broken


async def draft(task_id: str, packet: Packet, work_revision: str = "r1") -> dict:
    """Draft a packet."""


async def read(task_id: str) -> dict:
    """Read a task."""


def test_fields_without_their_object_are_put_into_it():
    """In a rehearsal a model sent them beside the other arguments, twice in five runs, and then said that it had submitted."""
    args = {"task_id": "task.1", "findings": [GOOD]}
    assert gather_fields(FunctionTool(draft), args, None) is None, "the call goes on"
    assert args == {"task_id": "task.1", "packet": {"findings": [GOOD]}}


def test_nothing_is_moved_if_it_is_not_clear_where_it_belongs():
    for args in (
        {"task_id": "task.1", "findings": [], "approved": True},
        {"task_id": "task.1", "packet": {"findings": []}, "findings": [GOOD]},
        {"task_id": "task.1"},
    ):
        before = dict(args)
        gather_fields(FunctionTool(draft), args, None)
        assert args == before
    args = {"task_id": "task.1", "findings": []}
    gather_fields(FunctionTool(read), args, None)
    assert args == {"task_id": "task.1", "findings": []}
