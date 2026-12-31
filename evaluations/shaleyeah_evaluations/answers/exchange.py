"""One question, what the tools returned for it, and the answer."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from functools import cached_property
from typing import Any

SKILL_TOOL = "load_skill"
"""Returns a procedure of the role and no fact of the task. A number in it supports nothing."""
RECORD_ID = re.compile(r"(?<![\w-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\w-])", re.IGNORECASE)
"""What a server gives a review or a grant. Some of its parts are digits alone, and it is no number."""
# "Nov. 22" goes on after its point.
_MONTHS = "".join(rf"(?<!\b{month})" for month in ("Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"))
_END = re.compile(_MONTHS + r"([.!?][\"”’)*_]*)\s+(?=[\"“(*_]*[A-ZÀ-Þ0-9$])")


@dataclass(frozen=True)
class ToolResult:
    tool: str
    result: Any


@dataclass(frozen=True)
class Finding:
    """Something in an answer that nothing supports. It names the rule, the words and their sentence."""

    rule: str
    words: str
    sentence: str

    def as_dict(self) -> dict[str, str]:
        return {"rule": self.rule, "words": self.words, "sentence": self.sentence}


def _leaves(value: Any) -> Iterator[Any]:
    """Every value inside a result. Text that holds JSON, as tools return it, is opened."""
    if isinstance(value, Mapping):
        for item in value.values():
            yield from _leaves(item)
    elif isinstance(value, list | tuple):
        for item in value:
            yield from _leaves(item)
    elif isinstance(value, str) and value[:1] in "{[":
        try:
            yield from _leaves(json.loads(value))
        except (ValueError, RecursionError):
            yield value
    else:
        yield value


def _names(value: Any) -> Iterator[str]:
    if isinstance(value, Mapping):
        for name, item in value.items():
            yield str(name)
            yield from _names(item)
    elif isinstance(value, list | tuple):
        for item in value:
            yield from _names(item)


def _lists(value: Any) -> Iterator[int]:
    if isinstance(value, Mapping):
        for item in value.values():
            yield from _lists(item)
    elif isinstance(value, list | tuple):
        yield len(value)
        for item in value:
            yield from _lists(item)


@dataclass(frozen=True)
class Exchange:
    """`given` is other text that the employee had and may repeat: the task, its sources and approved findings."""

    question: str
    results: tuple[ToolResult, ...]
    answer: str
    given: tuple[Any, ...] = field(default=())
    instruction: str = ""
    """The rules of the employee. It may quote them, and they hold no fact of the task."""

    @cached_property
    def facts(self) -> tuple[Any, ...]:
        """The values that an answer may rest on."""
        results = [item.result for item in self.results if item.tool != SKILL_TOOL]
        return tuple(_leaves([results, list(self.given)]))

    @cached_property
    def names(self) -> frozenset[str]:
        """The names of the fields in the results and in what the employee was given, such as `p90` or `evidenceState`."""
        return frozenset(_names([[item.result for item in self.results], list(self.given)]))

    @cached_property
    def lengths(self) -> frozenset[int]:
        """How many things each list holds, because an answer may count them."""
        return frozenset(_lists([item.result for item in self.results if item.tool != SKILL_TOOL]))


def in_json(text: str) -> Any:
    """The object or the list that an answer for a program holds, or nothing."""
    try:
        value = json.loads(text) if text.strip()[:1] in ("{", "[") else None
    except (ValueError, RecursionError):
        return None
    return value if isinstance(value, dict | list) else None


def sentences(text: str) -> list[str]:
    """The sentences of an answer. A line of a list or a table is one too, and so is each value of an answer in JSON."""
    if (value := in_json(text)) is not None:
        text = "\n".join(str(leaf) for leaf in _leaves(value) if leaf is not None and not isinstance(leaf, bool))
    return [part.strip() for part in _END.sub(r"\1\n", text).splitlines() if part.strip()]
