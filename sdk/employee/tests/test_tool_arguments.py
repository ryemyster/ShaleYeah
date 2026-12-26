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
