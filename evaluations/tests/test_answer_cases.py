"""The format of an answer case, and the answers that real models gave in rehearsals."""

import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.answers import unsupported_numbers
from shaleyeah_evaluations.answers.__main__ import main
from shaleyeah_evaluations.answers.cases import exchange_of, grade_case, load_cases

RECORDED = Path(__file__).parents[1] / "fixtures/answers/recorded-numbers.json"
CASES = load_cases(RECORDED)


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
def test_a_recorded_answer_is_judged_as_a_person_judged_it(case):
    assert grade_case(case, unsupported_numbers) == []


def test_the_recorded_answers_have_right_and_wrong_ones():
    wrong = [case for case in CASES if case["expect"]]
    assert (len(CASES), len(wrong)) == (13, 5)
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
