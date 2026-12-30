"""What one role may never claim, from a file of its package. A role writes phrases, and no code."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .. import EvaluationError

_ID = re.compile(r"[a-z][a-z0-9-]{1,63}")
_WORD = re.compile(r"[a-z]{3,40}(?: [a-z]{3,40})?")


@dataclass(frozen=True)
class AnswerRules:
    """`never` holds the name of each claim with its phrases. `...` in a phrase stands for up to five words. `work` holds
    what this role calls its own work. Without it, that is a packet, a draft, a review and the like."""

    never: tuple[tuple[str, tuple[str, ...]], ...] = ()
    work: tuple[str, ...] = ()


def _claim(value: dict) -> tuple[str, tuple[str, ...]]:
    name, phrases = value["id"], value["phrases"]
    long_enough = phrases and all(isinstance(phrase, str) and len(phrase.split()) > 1 for phrase in phrases)
    if set(value) != {"id", "phrases"} or not _ID.fullmatch(name) or not long_enough:
        raise ValueError
    return name, tuple(phrases)


def load_rules(path: Path) -> AnswerRules:
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
        work = value.pop("work", [])
        if set(value) != {"version", "never"} or value["version"] != "0.1.0" or type(work) is not list:
            raise ValueError
        if not all(isinstance(word, str) and _WORD.fullmatch(word) for word in work):
            raise ValueError
        return AnswerRules(never=tuple(_claim(item) for item in value["never"]), work=tuple(work))
    except (OSError, KeyError, TypeError, ValueError):
        raise EvaluationError("invalid_answer_rules") from None
