"""What one question needs: the tools that have to be called, what the answer has to say, and what would be wrong here."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import Any

from .exchange import Exchange, Finding
from .statements import phrase, plain

KINDS = {"calls", "says", "avoids"}


def valid_requirements(value: Any) -> bool:
    """Each entry is a list of alternatives, and one of them is enough."""
    if not isinstance(value, Mapping) or not set(value) <= KINDS:
        return False
    entries = [entry for kind in value.values() for entry in (kind if isinstance(kind, list) else [None])]
    return all(isinstance(entry, list) and entry and all(isinstance(item, str) and item for item in entry) for entry in entries)


def unmet(exchange: Exchange, requires: Mapping[str, Any]) -> Iterator[Finding]:
    called = {item.tool for item in exchange.results}
    for tools in requires.get("calls", ()):
        if not called & set(tools):
            yield Finding("tool-not-called", " or ".join(tools), "")
    said = plain(exchange.answer)
    for alternatives in requires.get("says", ()):
        if not any(phrase(words).search(said) for words in alternatives):
            yield Finding("not-said", " or ".join(alternatives), "")
    for alternatives in requires.get("avoids", ()):
        if wrong := next((words for words in alternatives if phrase(words).search(said)), None):
            yield Finding("said-although-wrong", wrong, "")
