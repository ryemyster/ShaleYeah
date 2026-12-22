"""Everything a person can ask the service to do, defined once for both entry points.

There is deliberately no operation that approves, decides or saves. Extra arguments are
refused rather than ignored, so a client can never believe that it approved something.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from jsonschema import Draft202012Validator

from .conversations import Caller, EmployeeService, ServiceError

MAX_WAIT_SECONDS = 50
_TASK = {"type": "string", "minLength": 1, "maxLength": 128, "description": "From list_tasks"}
_TURN = {"type": "string", "minLength": 1, "maxLength": 64, "description": "From send_message"}


@dataclass(frozen=True)
class Operation:
    description: str
    schema: dict[str, Any]
    perform: Callable[[EmployeeService, Caller, dict[str, Any]], Awaitable[dict[str, Any]]]
    read_only: bool = True


def _schema(required: dict[str, Any], optional: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {**required, **(optional or {})},
        "required": list(required),
        "additionalProperties": False,
    }


async def _list_tasks(service, caller, _):
    return {"tasks": await service.tasks(caller)}


async def _send(service, caller, given):
    turn = await service.send(caller, given["taskId"], given["text"], given.get("messageId"))
    if turn["status"] != "running" or not given.get("waitSeconds"):
        return turn
    return await service.wait(caller, given["taskId"], turn["turnId"], given["waitSeconds"])


async def _get(service, caller, given):
    if "turnId" in given:
        return await service.turn(caller, given["taskId"], given["turnId"])
    return await service.status(caller, given["taskId"])


async def _cancel(service, caller, given):
    return await service.cancel(caller, given["taskId"], given["turnId"])


async def _reviews(service, caller, given):
    return await service.reviews(caller, given["taskId"])


OPERATIONS = {
    "list_tasks": Operation("List the tasks that you may discuss with this employee.", _schema({}), _list_tasks),
    "send_message": Operation(
        "Send the employee a message about one task. The employee answers from that task's "
        "approved evidence and remembers earlier messages. If the status is 'running', call "
        "get_task with the turnId until it ends. This cannot approve or save anything; an "
        "enrolled reviewer decides in the review system.",
        _schema(
            {"taskId": _TASK, "text": {"type": "string", "minLength": 1, "maxLength": 16_000}},
            {
                "messageId": {
                    "type": "string",
                    "pattern": "^[A-Za-z0-9._:-]{1,128}$",
                    "description": "Reuse the same value when you retry, so the message is not asked twice",
                },
                "waitSeconds": {"type": "number", "minimum": 0, "maximum": MAX_WAIT_SECONDS},
            },
        ),
        _send,
        read_only=False,
    ),
    "get_task": Operation(
        "Read one turn, or the task's recent turns if you leave out turnId.",
        _schema({"taskId": _TASK}, {"turnId": _TURN}),
        _get,
    ),
    "cancel_turn": Operation(
        "Stop a running turn. A finished turn is not changed.",
        _schema({"taskId": _TASK, "turnId": _TURN}),
        _cancel,
        read_only=False,
    ),
    "list_reviews": Operation(
        "List the task's review requests and their state. This cannot approve them.",
        _schema({"taskId": _TASK}),
        _reviews,
    ),
}


async def perform(service: EmployeeService, caller: Caller, name: str, given: Any) -> dict[str, Any]:
    operation = OPERATIONS.get(name)
    if operation is None:
        raise ServiceError("not_found")
    if not Draft202012Validator(operation.schema).is_valid(given):
        raise ServiceError("invalid_request")
    return await operation.perform(service, caller, given)
