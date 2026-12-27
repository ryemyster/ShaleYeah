"""Ends a loop in which a model makes the same tool call again and again.

The limit of requests ends it too, but only after every one of them is spent, and without an answer.
"""

from __future__ import annotations

import json
from collections import Counter
from typing import Any

_ALLOWED = 2
"""A second look is useful, for example after a tool that failed once."""
_TOLD = (
    "You have made this call twice in this turn, with the same arguments. You already have its result: use it. If it "
    "was refused, change what it named, or tell the person what is missing. Do not make this call again."
)


class RepeatedCalls:
    """Counts the calls of each turn. It keeps their number and no result, and forgets them with the turn."""

    def __init__(self) -> None:
        self._turns: dict[str, Counter[str]] = {}

    def begin(self, callback_context: Any) -> None:
        self._turns[callback_context.invocation_id] = Counter()

    def end(self, callback_context: Any) -> None:
        self._turns.pop(callback_context.invocation_id, None)

    def before_tool(self, tool: Any, args: dict[str, Any], tool_context: Any) -> dict[str, Any] | None:
        """ADK takes an answer from here in place of the call."""
        made = self._turns.setdefault(tool_context.invocation_id, Counter())
        call = json.dumps([tool.name, args], sort_keys=True, default=str)
        made[call] += 1
        if made[call] <= _ALLOWED:
            return None
        refusal = {"success": False, "blocker": {"code": "repeated_call"}, "whatNow": _TOLD}
        return {"isError": True, "structuredContent": refusal}
