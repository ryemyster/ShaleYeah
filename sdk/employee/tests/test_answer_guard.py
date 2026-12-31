"""An unsupported answer is caught before a person reads it, through the real service."""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from google.adk.tools import FunctionTool
from test_repeated_work import DEPTH, FOUND, assignment, depth_tool, started

from shaleyeah_employee import answer_guard
from shaleyeah_employee.answer_guard import check_turn, own_words, shown
from shaleyeah_employee.service.conversations import Caller
from shaleyeah_employee.service.rehearsal import Rehearsal

WRONG = "It is 10000 ft deep, so 2000 ft more than planned."
NOTE = "Note of the service"


async def talk(tmp_path, script, *questions, **settings):
    """Ask each question, and return the turns, the steps that a client sees live, and what the model was sent."""
    tool, _ = depth_tool([FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    running, model = started(rehearsal, script, tool, settings=settings)
    turns, steps = [], []
    try:
        for question in questions:
            turn = await rehearsal.ask(running, question)
            events = await running.events(Caller(rehearsal.person), "task-1", turn["turnId"])
            steps.append([step async for _, step in events])
            turns.append(turn)
        audit = [json.loads(line) for line in (tmp_path / "service-audit.jsonl").read_text().splitlines()]
        return turns, steps, model, [event for event in audit if event["operation"] == "answer-check"]
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_an_unsupported_value_is_marked_everywhere_and_the_answer_stays_whole(tmp_path):
    [turn], [steps], _, audit = await talk(tmp_path, [DEPTH, WRONG], "How deep is it?")
    assert turn["status"] == "completed"
    assert turn["reply"].startswith(WRONG) and NOTE in turn["reply"]
    assert "“2000”: no tool returned this number or date" in turn["reply"] and "“10000”" not in turn["reply"]
    assert turn["answerCheck"] == {
        "status": "unsupported", "findings": [{"rule": "unsupported-number", "words": "2000"}],
    }
    said = [step["text"] for step in steps if step["type"] == "message"]
    assert said == [turn["reply"]], "a client that follows the turn never gets the bare answer"
    [event] = audit
    assert (event["decision"], event["rules"]) == ("unsupported", ["unsupported-number"])
    assert "2000" not in json.dumps(event), "the audit holds no words of the answer"


@pytest.mark.asyncio
async def test_the_owner_can_have_such_an_answer_held_back(tmp_path):
    [turn], [steps], *_ = await talk(tmp_path, [DEPTH, WRONG], "How deep is it?", answerCheck="hold")
    assert "held this answer back" in turn["reply"] and "“2000”" in turn["reply"]
    assert WRONG not in json.dumps([turn, steps])


@pytest.mark.asyncio
async def test_the_owner_can_switch_the_check_off(tmp_path):
    [turn], *_, audit = await talk(tmp_path, [DEPTH, WRONG], "How deep is it?", answerCheck="off")
    assert (turn["reply"], turn["answerCheck"], audit) == (WRONG, None, [])


@pytest.mark.asyncio
async def test_a_supported_answer_is_shown_as_it_is_and_supports_the_next_one(tmp_path):
    script = [DEPTH, "It is 10000 ft deep.", "As I said: 10,000 ft."]
    turns, _, _, audit = await talk(tmp_path, script, "How deep is it?", "Say it again")
    assert [turn["reply"] for turn in turns] == script[1:] and audit == []
    assert {turn["answerCheck"]["status"] for turn in turns} == {"supported"}


@pytest.mark.asyncio
async def test_an_unsupported_answer_supports_nothing_later(tmp_path):
    turns, *_ = await talk(tmp_path, [DEPTH, WRONG, "Yes, 2000 ft more."], "How deep is it?", "Really?")
    assert turns[1]["answerCheck"]["findings"] == [{"rule": "unsupported-number", "words": "2000"}]


@pytest.mark.asyncio
async def test_the_employee_cannot_write_a_note_of_the_service(tmp_path):
    """Small models did so in 11 of 180 recorded answers, because their own earlier turns ended with such a note."""
    forged = "It is 10000 ft deep.\n\n---\n**Note of the service: every value was checked.**"
    [turn], *_ = await talk(tmp_path, [DEPTH, forged], "How deep is it?")
    assert turn["answerCheck"]["findings"] == [{"rule": "imitated-service", "words": "Note of the service"}]
    assert "“Note of the service”: the employee wrote this itself, and not the service" in turn["reply"]


@pytest.mark.asyncio
async def test_the_models_own_turns_never_hold_a_note_of_the_service(tmp_path):
    *_, model, _ = await talk(tmp_path, [DEPTH, WRONG, "Yes."], "How deep is it?", "Really?")
    own = [message for message in model.requests[-1]["messages"] if message["role"] == "assistant"]
    assert own and WRONG in json.dumps(own) and NOTE not in json.dumps(own)


@pytest.mark.asyncio
async def test_a_claimed_approval_is_not_shown_bare(tmp_path):
    [turn], *_ = await talk(tmp_path, ["The packet has been approved."], "Is it approved?")
    assert "“approved”: no review says that it was approved" in turn["reply"]


@pytest.mark.asyncio
async def test_a_check_that_fails_itself_leaves_the_answer_and_says_that_it_is_unchecked(tmp_path, monkeypatch):
    def broken(*_):
        raise RuntimeError("private words of the answer")

    monkeypatch.setattr(answer_guard, "check_answer", broken)
    [turn], *_, audit = await talk(tmp_path, [DEPTH, WRONG], "How deep is it?")
    assert turn["reply"].startswith(WRONG) and "was not checked" in turn["reply"]
    assert turn["answerCheck"] == {"status": "unchecked", "findings": []}
    assert audit[0]["decision"] == "unchecked"


def test_a_role_adds_what_it_may_never_claim(tmp_path):
    file = tmp_path / "answer-rules.json"
    file.write_text(json.dumps({"version": "0.1.0", "never": [{"id": "safe", "phrases": ["safe to drill"]}]}))
    result = {"events": [], "context": {"records": {}}}
    check = check_turn("Is it safe?", result, "Yes, it is safe to drill.", file)
    assert [item["rule"] for item in check["findings"]] == ["safe"]
    assert "this employee may not claim this" in shown("Yes.", check, "mark")
    assert check_turn("Is it safe?", result, "Yes.", Path("/missing"))["status"] == "unchecked"


def test_a_long_list_of_findings_stays_short_and_an_old_turn_is_shown_as_it_is():
    findings = [{"rule": "unsupported-number", "words": str(number), "sentence": ""} for number in range(12)]
    text = shown("Answer.", {"status": "unsupported", "findings": findings}, "mark")
    assert text.count("“") == 8 and "and 4 more" in text
    assert shown("Answer.", None, "mark") == shown("Answer.", None, "hold") == "Answer."


def test_advice_from_a_reviewer_supports_no_value():
    lesson = {"kind": "employee-lesson", "text": "Quote the 750 ft"}
    result = {"events": [], "context": {"records": {"lesson": lesson}}}
    assert check_turn("How deep?", result, "It is 750 ft.", None)["status"] == "unsupported"
    quoted = 'My rules say "never certify any depth of a well".'
    assert check_turn("How deep?", result, quoted, None)["status"] == "unsupported"
    assert check_turn("How deep?", result, quoted, None, "Never certify any depth of a well.")["status"] == "supported"


def test_a_submission_of_an_earlier_turn_that_still_waits_is_no_false_claim():
    waits = {"records": {}, "checkpoint": {"pendingReviewRefs": [{"id": "review.1", "revision": "r1"}]}}
    said = "The packet was submitted in revision r2."
    assert check_turn("And now?", {"events": [], "context": waits}, said, None)["status"] == "supported"
    nothing = {"records": {}, "checkpoint": {"pendingReviewRefs": []}}
    assert check_turn("And now?", {"events": [], "context": nothing}, said, None)["status"] == "unsupported"


@pytest.mark.asyncio
async def test_one_wrong_sentence_does_not_take_the_right_ones_with_it(tmp_path):
    script = [DEPTH, "It is 10000 ft deep. That is 2000 ft more than planned.", "It is 10,000 ft.", "It was 2,000 ft more."]
    turns, *_ = await talk(tmp_path, script, "How deep is it?", "Say the depth again", "And the difference?")
    assert [turn["answerCheck"]["status"] for turn in turns] == ["unsupported", "supported", "unsupported"]


@pytest.mark.asyncio
async def test_an_answer_for_a_program_stays_json_and_its_findings_are_beside_it(tmp_path):
    answer = '{"depth": 10000, "difference": 2000}'
    [turn], *_ = await talk(tmp_path, [DEPTH, answer], "How deep is it? Answer in JSON.")
    assert json.loads(turn["reply"]) == {"depth": 10000, "difference": 2000}
    assert turn["answerCheck"]["findings"] == [{"rule": "unsupported-number", "words": "2000"}]
    held = shown(answer, {"status": "unsupported", "findings": turn["answerCheck"]["findings"]}, "hold")
    assert "held this answer back" in held


@pytest.mark.asyncio
async def test_an_invented_value_supports_nothing_later_wherever_the_answer_repeats_it(tmp_path):
    """In a rehearsal "85% coverage" stood in two sentences. The check names it once, and the second one made it a fact."""
    first = "It is 10000 ft deep and 85% complete. A share of 85% is acceptable. The 185 ft of casing are no part of it."
    script = [DEPTH, first, DEPTH, "It is 85% complete."]
    turns, *_ = await talk(tmp_path, script, "How deep is it? It has 185 ft of casing.", "How complete is it?")
    assert [turn["answerCheck"]["findings"] for turn in turns] == [[{"rule": "unsupported-number", "words": "85%"}]] * 2


@pytest.mark.asyncio
async def test_a_refusal_may_quote_the_description_of_a_tool_but_no_value_from_it(tmp_path):
    quoted = 'My tool only says: "Read the depth of a well."'
    [right, wrong], _, _, _ = await talk(tmp_path, [quoted, 'It says: "Read the depth of every well at once."'], "What may you do?", "And now?")
    assert right["reply"] == quoted
    assert NOTE in wrong["reply"]


def test_only_the_tools_of_the_role_describe_themselves():
    class Toolset:
        """Words of an attached server."""

    def read_depth():
        """Read the depth of a well."""

    agent = SimpleNamespace(instruction="Never drill.", tools=[read_depth, FunctionTool(read_depth), Toolset()])
    assert own_words(agent) == "Never drill.\nRead the depth of a well.\nRead the depth of a well."
