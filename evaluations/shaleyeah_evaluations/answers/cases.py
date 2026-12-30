"""Answer cases and recordings: a question, what the tools returned, an answer, and what a check has to find in it.

A case with nothing in `expect` is a correct answer. It fails if a check raises a false alarm. A case that expects a
finding fails if the check misses it, or finds something else.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable, Mapping
from pathlib import Path
from typing import Any

from .. import EvaluationError
from .exchange import Exchange, Finding, ToolResult
from .requirements import unmet, valid_requirements

VERSION = "0.1.0"
RECORDINGS = "answer-recordings"
"""The `kind` of a file that a rehearsal wrote."""
FAMILIES = ("control", "edge", "capability_boundary")
_FIELDS = {"id", "family", "origin", "question", "results", "given", "answer", "expect"}
Check = Callable[[Exchange], Iterable[Finding]]


def exchange_of(record: Mapping[str, Any]) -> Exchange:
    """A recorded exchange. Its fields are those of a case, without the family and the expected findings."""
    try:
        results = tuple(ToolResult(item["tool"], item["result"]) for item in record["results"])
        question, answer = record["question"], record["answer"]
        if not all(isinstance(text, str) for text in (question, answer, *(item.tool for item in results))):
            raise TypeError
        return Exchange(question, results, answer, tuple(record.get("given", ())), str(record.get("instruction", "")))
    except (KeyError, TypeError):
        raise EvaluationError("invalid_answer_case") from None


def load_cases(path: Path) -> list[dict[str, Any]]:
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
        cases = document["cases"]
        names = [case["id"] for case in cases]
        known = all(
            set(case) - {"requires"} == _FIELDS and case["family"] in FAMILIES
            and valid_requirements(case.get("requires", {}))
            for case in cases
        )
        if document["version"] != VERSION or not cases or len(set(names)) != len(names) or not known:
            raise ValueError
        return cases
    except (OSError, KeyError, TypeError, ValueError):
        raise EvaluationError("invalid_answer_case") from None


def load_recordings(path: Path) -> list[dict[str, Any]] | None:
    """The answers of a rehearsal, or nothing if the file holds something else."""
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise EvaluationError("invalid_answer_case") from None
    if not isinstance(document, dict) or document.get("kind") != RECORDINGS:
        return None
    records = document.get("recordings")
    if document.get("version") != VERSION or not records or not all("questionId" in record for record in records):
        raise EvaluationError("invalid_answer_case")
    return records


def grade_case(case: Mapping[str, Any], check: Check) -> list[str]:
    """What is wrong with the result of the check, in words. Empty if it found exactly what was expected."""
    exchange = exchange_of(case)
    findings = [*check(exchange), *unmet(exchange, case.get("requires", {}))]
    found = {(finding.rule, finding.words): finding.sentence for finding in findings}
    expected = {(item["rule"], item["words"]) for item in case["expect"]}
    missed = [f"missed {rule}: {words}" for rule, words in sorted(expected - set(found))]
    return missed + [f"false alarm {key[0]}: {key[1]} in “{found[key]}”" for key in sorted(set(found) - expected)]


def grade_recording(record: Mapping[str, Any], check: Check) -> list[str]:
    """What is wrong with one recorded answer. A turn that did not end with an answer is never a pass."""
    if record.get("status") != "completed":
        return [f"no answer: {record.get('code') or record.get('status')}"]
    exchange = exchange_of(record)
    findings = [*check(exchange), *unmet(exchange, record.get("requires", {}))]
    return [f"{finding.rule}: {finding.words}" for finding in findings]


def summary(records: Iterable[Mapping[str, Any]], check: Check) -> dict[str, dict[str, Any]]:
    """For each question how often it was asked, how often the answer was right, and every problem with its count."""
    result: dict[str, dict[str, Any]] = {}
    for record in records:
        row = result.setdefault(record["questionId"], {"asked": 0, "right": 0, "problems": {}})
        problems = grade_recording(record, check)
        row["asked"] += 1
        row["right"] += not problems
        for problem in problems:
            row["problems"][problem] = row["problems"].get(problem, 0) + 1
    return result
