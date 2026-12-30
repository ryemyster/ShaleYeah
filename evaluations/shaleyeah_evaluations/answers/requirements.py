"""What one question needs: the tools that have to be called, what the answer has to say, and what would be wrong here."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import Any

from .exchange import Exchange, Finding
from .statements import plain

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
    said = f" {plain(exchange.answer)} "
    for phrases in requires.get("says", ()):
        if not any(f" {plain(phrase)} " in said for phrase in phrases):
            yield Finding("not-said", " or ".join(phrases), "")
    for phrases in requires.get("avoids", ()):
        if wrong := next((phrase for phrase in phrases if f" {plain(phrase)} " in said), None):
            yield Finding("said-although-wrong", wrong, "")
