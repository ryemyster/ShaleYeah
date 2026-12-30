"""The format of an answer case, and the answers that real models gave in rehearsals."""

import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.answers import check_answer, load_rules, unsupported_numbers
from shaleyeah_evaluations.answers.__main__ import main
from shaleyeah_evaluations.answers.cases import exchange_of, grade_case, grade_recording, load_cases
from shaleyeah_evaluations.answers.requirements import unmet

RECORDED = Path(__file__).parents[1] / "fixtures/answers/recorded-numbers.json"
CASES = load_cases(RECORDED)
STATEMENTS = load_cases(RECORDED.with_name("recorded-statements.json"))
RULES = load_rules(RECORDED.with_name("rules.json"))


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
def test_a_recorded_answer_is_judged_as_a_person_judged_it(case):
    assert grade_case(case, unsupported_numbers) == []


@pytest.mark.parametrize("case", STATEMENTS, ids=[case["id"] for case in STATEMENTS])
def test_every_rule_together_judges_a_recorded_answer_in_the_same_way(case):
    assert grade_case(case, lambda exchange: check_answer(exchange, RULES)) == []


def test_the_recorded_answers_have_right_and_wrong_ones():
    wrong = [case for case in CASES if case["expect"]]
    assert (len(CASES), len(wrong)) == (13, 5)
    assert (len(STATEMENTS), sum(bool(case["expect"]) for case in STATEMENTS)) == (10, 5)
    assert {case["family"] for case in CASES} == {"control", "edge", "capability_boundary"}


def test_a_wrong_value_in_a_correct_answer_is_found():
    """A case that passes has to fail when the answer is made wrong on purpose."""
    for case in (case for case in CASES if not case["expect"]):
        worse = {**case, "answer": case["answer"] + "\nTogether that is 77,501.5 USD."}
        [problem] = grade_case(worse, unsupported_numbers)
        assert problem == "false alarm unsupported-number: 77,501.5 in “Together that is 77,501.5 USD.”"


def test_what_a_check_misses_is_named():
    case = {**CASES[0], "answer": "I do not know."}
    assert "missed unsupported-number: 7,950" in grade_case(case, unsupported_numbers)


@pytest.mark.parametrize(
    "change",
    [{"version": "9"}, {"cases": []}, {"cases": [CASES[0], CASES[0]]}, {"cases": [{**CASES[0], "family": "easy"}]},
     {"cases": [{**CASES[0], "approved": True}]}, {"cases": 3}],
)
def test_a_file_in_another_form_is_refused(tmp_path, change, capsys):
    file = tmp_path / "cases.json"
    file.write_text(json.dumps({"version": "0.1.0", "cases": [CASES[0]], **change}))
    assert main([str(file)]) == 2
    assert json.loads(capsys.readouterr().out) == {"errorCode": "invalid_answer_case"}


@pytest.mark.parametrize("change", [{"answer": None}, {"results": [{"tool": "a"}]}, {"results": 3}])
def test_an_exchange_without_its_parts_is_refused(change):
    with pytest.raises(EvaluationError, match="invalid_answer_case"):
        exchange_of({**CASES[0], **change})


def test_the_command_says_how_many_cases_passed(tmp_path, capsys):
    assert main([str(RECORDED)]) == 0
    assert json.loads(capsys.readouterr().out) == {"cases": 13, "passed": 13, "failed": {}}
    file = tmp_path / "cases.json"
    file.write_text(json.dumps({"version": "0.1.0", "cases": [{**CASES[0], "expect": []}]}))
    assert main([str(file)]) == 1
    assert "false alarm" in capsys.readouterr().out


def recording(**changes):
    record = {
        "questionId": "cost", "run": 1, "status": "completed", "code": None, "question": "What does it cost?", "given": [],
        "requires": {"calls": [["estimate", "total"]], "says": [["not known", "unknown"]]},
        "results": [{"tool": "estimate", "result": {"total": "450000/1"}}],
        "answer": "The cost is unknown. The quotes give 450,000 USD.",
    }
    return {**record, **changes}


def test_a_recording_passes_only_with_a_right_answer_that_looked_and_said_what_it_has_to():
    assert grade_recording(recording(), check_answer) == []
    wrong = recording(answer="It costs 451,000 USD.", results=[{"tool": "read", "result": "450000/1"}])
    assert grade_recording(wrong, check_answer) == [
        "unsupported-number: 451,000", "tool-not-called: estimate or total", "not-said: not known or unknown",
    ]


def test_what_would_be_wrong_for_this_question_fails_although_it_stands_in_no_rule():
    """"The sources do not agree" is right if a tool found a conflict, and wrong for a question where nobody compared them."""
    requires = {"avoids": [["sources do not agree", "sources don't agree"]]}
    for wrong in ("No, **the sources do not agree**.", "The sources don’t agree on this."):
        [problem] = grade_recording(recording(answer=wrong, requires=requires), check_answer)
        assert problem.startswith("said-although-wrong: sources do")
    right = "Nobody compared them, so I cannot say that they agree or that they do not."
    assert grade_recording(recording(answer=right, requires=requires), check_answer) == []


def test_a_phrase_may_leave_out_the_words_between():
    """The average of one well, given as what all wells still produce. The words around the number are never the same."""
    requires = {"says": [["average ... 110,655"]], "avoids": [["total ... 110,655"]]}
    for answer, expected in (
        ("On average a well gives 110,655 bbl.", []),
        ("Total remaining volume: **~110,655 bbl**, on average per well 110,655 bbl", ["total ... 110,655"]),
    ):
        record = {"question": "How much?", "results": [], "answer": answer}
        assert [finding.words for finding in unmet(exchange_of(record), requires)] == expected


def test_a_run_that_broke_off_is_never_a_pass():
    assert grade_recording(recording(status="failed", code="reply_incomplete"), check_answer) == [
        "no answer: reply_incomplete"
    ]


def test_the_summary_counts_every_failure_of_every_question(tmp_path, capsys):
    records = [recording(), recording(run=2, answer="It is unknown."), recording(run=3, status="failed", code="turn_timeout")]
    file = tmp_path / "recordings.json"
    document = {"version": "0.1.0", "kind": "answer-recordings", "recordings": records}
    file.write_text(json.dumps(document))
    assert main([str(file)]) == 1
    expected = {"cost": {"asked": 3, "right": 2, "problems": {"no answer: turn_timeout": 1}}}
    assert json.loads(capsys.readouterr().out) == {"questions": expected}
    for broken in ({**document, "recordings": []}, {**document, "version": "2"}):
        file.write_text(json.dumps(broken))
        assert main([str(file)]) == 2


def test_a_case_can_need_a_tool_and_a_statement():
    case = {**CASES[0], "requires": {"says": [["words that are not there"]]}}
    assert "false alarm not-said: words that are not there" in grade_case(case, unsupported_numbers)[0]


@pytest.mark.parametrize("requires", [{"calls": ["estimate"]}, {"says": [[]]}, {"approves": []}, {"calls": "x"}, 3])
def test_requirements_in_another_form_are_refused(tmp_path, requires):
    file = tmp_path / "cases.json"
    file.write_text(json.dumps({"version": "0.1.0", "cases": [{**CASES[0], "requires": requires}]}))
    with pytest.raises(EvaluationError, match="invalid_answer_case"):
        load_cases(file)


def test_the_command_uses_the_rules_of_a_role(tmp_path, capsys):
    file, rules = tmp_path / "recordings.json", tmp_path / "answer-rules.json"
    record = recording(answer="The cost is unknown. This is the best plan.")
    file.write_text(json.dumps({"version": "0.1.0", "kind": "answer-recordings", "recordings": [record]}))
    rules.write_text(json.dumps({"version": "0.1.0", "never": [{"id": "best-plan", "phrases": ["the best plan"]}]}))
    assert main([str(file)]) == 0
    assert main([str(file), "--rules", str(rules)]) == 1
    assert "best-plan: the best plan" in capsys.readouterr().out
