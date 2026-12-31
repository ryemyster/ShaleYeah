"""An answer that ends with the employee's next step. Nothing runs after an answer, so the person waits for nothing."""

from __future__ import annotations

import re
from collections.abc import Iterator

from .exchange import Exchange, Finding, in_json, sentences

_STEP = re.compile(
    # "I must use what is declared" is a rule, and no step.
    r"(?!i must use\b)\b(?:i will|i['’]ll|let me|i need to|i still need to|i am going to|i['’]m going to|i must)(?: first| now| then| also)*\s+"
    r"(?:call|use|load|read|compare|calculate|submit|try|check|look|get|retrieve|fetch|run|review|prepare|proceed|draft|start)\b",
    re.IGNORECASE,
)
# A condition or a question waits for somebody else, wherever it stands.
_WAITS = re.compile(r"\b(?:once|after|if|when|until|unless|before|would|please|prefer|want|say|tell)\b|\?", re.IGNORECASE)
# A denial counts from the step on. "Since there is no answer yet, I will now call it" denies something else.
_DENIES = re.compile(r"\b(?:cannot|not|no|only)\b|n['’]t\b", re.IGNORECASE)


def only_announced(exchange: Exchange) -> Iterator[Finding]:
    """The last sentence only announces a step that the employee could have taken itself."""
    if in_json(exchange.answer) is not None or not (said := sentences(exchange.answer)):
        return
    if (step := _STEP.search(said[-1])) and not _WAITS.search(said[-1]) and not _DENIES.search(said[-1], step.start()):
        yield Finding("only-announced", step[0], said[-1])
