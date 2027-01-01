"""What the Market Analyst says to a person: its questions, its rules, and right and wrong answers."""

import json
from functools import partial
from pathlib import Path

import pytest
from shaleyeah_employee.rehearse import load_questions
from shaleyeah_evaluations.answers import check_answer, load_rules
from shaleyeah_evaluations.answers.cases import grade_case, load_cases
from shaleyeah_evaluations.responsibilities import gaps

from app.agent import MARKET_ANALYST, root_agent

ROOT = Path(__file__).parent / "eval"
ANSWERS = load_cases(ROOT / "answer-cases.json")


def test_the_questions_of_a_rehearsal_and_the_forbidden_claims_fit_the_role():
    offered = {getattr(tool, "name", getattr(tool, "__name__", "")) for tool in root_agent.tools}
    questions = load_questions(ROOT / "questions.json")
    needed = [item.get("requires", {}).get("calls", []) for item in questions]
    assert {tool for calls in needed for tools in calls for tool in tools} <= offered
    assert sum(bool(item.get("keptApart")) for item in questions) == 3
    assert load_rules(MARKET_ANALYST.answer_rules).never


def test_every_part_of_the_role_has_its_cases_or_a_reason():
    page = (ROOT.parents[1] / "docs/EVALUATIONS.md").read_text()
    dataset = json.loads((ROOT / "datasets/market-performance.json").read_text())
    names = {case["eval_case_id"] for case in dataset["eval_cases"]}
    assert gaps(page, names | {case["id"] for case in ANSWERS}) == []


@pytest.mark.parametrize("case", ANSWERS, ids=[case["id"] for case in ANSWERS])
def test_a_wrong_sentence_is_found_and_a_right_one_passes(case):
    rules = load_rules(MARKET_ANALYST.answer_rules)
    assert grade_case(case, partial(check_answer, rules=rules)) == []
