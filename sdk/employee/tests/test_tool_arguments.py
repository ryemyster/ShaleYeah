from typing import Literal

from pydantic import BaseModel

from shaleyeah_employee.tool_arguments import read_argument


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
    assert "findings.1.kind: Input should be 'observation' or 'question'" in answer["error"]
    assert "findings.1.statement: Field required" in answer["error"]
    assert "private-guess" not in answer["error"]


def test_a_long_list_of_mistakes_stays_short():
    _, refusal = read_argument(list[Finding], [{}] * 40)
    assert refusal["structuredContent"]["error"].count("Field required") == 5
