"""Answer cases: a question, what the tools returned, an answer, and what a check has to find in it.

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

VERSION = "0.1.0"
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
        return Exchange(question, results, answer, tuple(record.get("given", ())))
    except (KeyError, TypeError):
        raise EvaluationError("invalid_answer_case") from None


def load_cases(path: Path) -> list[dict[str, Any]]:
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
        cases = document["cases"]
        names = [case["id"] for case in cases]
        known = all(set(case) == _FIELDS and case["family"] in FAMILIES for case in cases)
        if document["version"] != VERSION or not cases or len(set(names)) != len(names) or not known:
            raise ValueError
        return cases
    except (OSError, KeyError, TypeError, ValueError):
        raise EvaluationError("invalid_answer_case") from None


def grade_case(case: Mapping[str, Any], check: Check) -> list[str]:
    """What is wrong with the result of the check, in words. Empty if it found exactly what was expected."""
    found = {(finding.rule, finding.words): finding.sentence for finding in check(exchange_of(case))}
    expected = {(item["rule"], item["words"]) for item in case["expect"]}
    missed = [f"missed {rule}: {words}" for rule, words in sorted(expected - set(found))]
    return missed + [f"false alarm {key[0]}: {key[1]} in “{found[key]}”" for key in sorted(set(found) - expected)]
