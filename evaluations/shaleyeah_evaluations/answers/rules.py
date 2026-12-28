"""What one role may never claim, from a file of its package. A role writes phrases, and no code."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .. import EvaluationError

_ID = re.compile(r"[a-z][a-z0-9-]{1,63}")


@dataclass(frozen=True)
class AnswerRules:
    """`never` holds the name of each claim with its phrases. `...` in a phrase stands for up to five words."""

    never: tuple[tuple[str, tuple[str, ...]], ...] = ()


def _claim(value: dict) -> tuple[str, tuple[str, ...]]:
    name, phrases = value["id"], value["phrases"]
    long_enough = phrases and all(isinstance(phrase, str) and len(phrase.split()) > 1 for phrase in phrases)
    if set(value) != {"id", "phrases"} or not _ID.fullmatch(name) or not long_enough:
        raise ValueError
    return name, tuple(phrases)


def load_rules(path: Path) -> AnswerRules:
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
        if set(value) != {"version", "never"} or value["version"] != "0.1.0":
            raise ValueError
        return AnswerRules(never=tuple(_claim(item) for item in value["never"]))
    except (OSError, KeyError, TypeError, ValueError):
        raise EvaluationError("invalid_answer_rules") from None
