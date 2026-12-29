"""Structured tool arguments that a model writes, such as the findings of a draft."""

from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, TypeAdapter, ValidationError

_MAX_REASONS = 5
_SURPLUS = frozenset("]} \t\r\n")


def _plain(value: Any) -> Any:
    if isinstance(value, BaseModel):
        return value.model_dump()
    return [_plain(item) for item in value] if isinstance(value, list) else value


def _without_surplus(text: str) -> str:
    """The same text without closing brackets after its end. A small model counts them wrong in a deep object, and
    repeats it. Nothing else may follow the value, so that nothing that somebody wrote is dropped."""
    try:
        _, end = json.JSONDecoder().raw_decode(text.lstrip())
    except (ValueError, RecursionError):
        return text
    stripped = text.lstrip()
    return stripped[:end] if set(stripped[end:]) <= _SURPLUS else text


def refuse_arguments(reasons: str) -> dict[str, Any]:
    """An answer for the model that says which fields are wrong, so that it can correct them."""
    refusal = {
        "success": False,
        "error": f"Some entries do not fit. {reasons}",
        "blocker": {"code": "invalid_arguments"},
        "error_type": "user_action",
    }
    return {"isError": True, "structuredContent": refusal}


def read_argument(kind: Any, value: Any) -> tuple[Any, dict[str, Any] | None]:
    """The argument as `kind`, a model or a list of models. Or an answer for the model that says which fields are
    wrong, so that it can correct them.

    ADK converts such an argument too, but hands it over unchecked when something in it does not fit. A small model
    may write the whole object as JSON text; that is read too, and checked in the same way.
    """
    try:
        wanted = TypeAdapter(kind)
        if isinstance(value, str):
            return wanted.validate_json(_without_surplus(value)), None
        return wanted.validate_python(_plain(value)), None
    except ValidationError as error:
        # Names of fields and what they may hold. The value itself is not repeated.
        problems = error.errors(include_url=False, include_context=False, include_input=False)
        reasons = [
            f"{'.'.join(str(part) for part in problem['loc'])}: {problem['msg']}"
            for problem in problems[:_MAX_REASONS]
        ]
        return None, refuse_arguments("; ".join(reasons))
