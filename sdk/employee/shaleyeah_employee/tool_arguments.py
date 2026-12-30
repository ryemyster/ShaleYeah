"""Structured tool arguments that a model writes, such as the findings of a draft."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from inspect import signature
from typing import Any, get_type_hints

from google.adk.tools.base_toolset import BaseToolset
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


_TASK = {"task_id": "id", "task_revision": "revision"}
"""The parameters that name the task of a conversation, and where the task has them."""


def about_task(tools: Iterable[Any]) -> set[str]:
    """The names of the role's own tools that ask for the task. A tool that an owner attached is none of them."""
    functions = [getattr(tool, "func", tool) for tool in tools if not isinstance(tool, BaseToolset)]
    return {item.__name__ for item in functions if callable(item) and _TASK.keys() <= signature(item).parameters.keys()}


def name_task(args: dict[str, Any], task: Mapping[str, Any]) -> None:
    """Name the task of the conversation, if the model left it out. Another task that it does name goes to the server,
    which refuses it."""
    args.update({name: task[key] for name, key in _TASK.items() if not args.get(name)})


def _written_parameter(tool: Any) -> tuple[str, type[BaseModel], set[str]] | None:
    """The one parameter of a tool that holds an object, its kind, and the names of all parameters."""
    function = getattr(tool, "func", None)
    if function is None:
        return None
    kinds = {name: kind for name, kind in get_type_hints(function).items() if name != "return"}
    objects = [(name, kind) for name, kind in kinds.items() if isinstance(kind, type) and issubclass(kind, BaseModel)]
    return (*objects[0], set(kinds)) if len(objects) == 1 else None


def gather_fields(tool: Any, args: dict[str, Any], tool_context: Any) -> None:
    """ADK calls this before a tool. A small model may leave out the object and send its fields beside the other arguments,
    and ADK's answer to that did not help it. So they are put where they belong, and checked there like any others.

    Nothing is moved unless every argument that the tool does not know is a field of the missing object.
    """
    if not (found := _written_parameter(tool)):
        return
    name, kind, known = found
    fields = args.keys() - known
    if name not in args and fields and fields <= kind.model_fields.keys():
        args[name] = {field: args.pop(field) for field in sorted(fields)}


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
