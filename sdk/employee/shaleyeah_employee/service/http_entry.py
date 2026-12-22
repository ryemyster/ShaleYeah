"""The same operations as JSON over HTTP, with live progress, for in-house applications."""

from __future__ import annotations

import json
from typing import Any

from sse_starlette import EventSourceResponse
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .conversations import EmployeeService, ServiceError
from .operations import perform

_MAX_BODY = 65_536
_STATUS = {
    "invalid_request": 400,
    "access_denied": 403,
    "not_found": 404,
    "turn_in_progress": 409,
    "too_large": 413,
    "service_busy": 429,
}


async def _body(request: Request) -> dict[str, Any]:
    received = b""
    async for chunk in request.stream():
        received += chunk
        if len(received) > _MAX_BODY:
            raise ServiceError("too_large")
    try:
        value = json.loads(received)
    except (ValueError, RecursionError):
        raise ServiceError("invalid_request") from None
    if not isinstance(value, dict) or "taskId" in value:
        raise ServiceError("invalid_request")
    return value


def _refusal(error: ServiceError) -> JSONResponse:
    return JSONResponse({"error": error.code}, _STATUS.get(error.code, 503))


def routes(service: EmployeeService) -> list[Route]:
    def route(path: str, method: str, name: str) -> Route:
        async def endpoint(request: Request) -> Response:
            try:
                given = await _body(request) if name == "send_message" else {}
                given.update(request.path_params)
                result = await perform(service, request.state.caller, name, given)
            except ServiceError as error:
                return _refusal(error)
            return JSONResponse(result, 202 if result.get("status") == "running" else 200)

        return Route(path, endpoint, methods=[method])

    async def events(request: Request) -> Response:
        """Follow a turn. After a lost connection, a browser sends Last-Event-ID by itself."""
        last = request.headers.get("last-event-id", "0")
        try:
            if not last.isascii() or not last.isdigit() or len(last) > 9:
                raise ServiceError("invalid_request")
            steps = await service.events(request.state.caller, **_names(request), after=int(last))
        except ServiceError as error:
            return _refusal(error)

        async def stream():
            try:
                async for number, step in steps:
                    yield {"id": str(number), "event": step["type"], "data": json.dumps(step)}
            except ServiceError as error:  # For example, access was withdrawn while following.
                yield {"event": "error", "data": json.dumps({"error": error.code})}

        return EventSourceResponse(stream())

    return [
        route("/v1/tasks", "GET", "list_tasks"),
        route("/v1/tasks/{taskId}", "GET", "get_task"),
        route("/v1/tasks/{taskId}/messages", "POST", "send_message"),
        route("/v1/tasks/{taskId}/reviews", "GET", "list_reviews"),
        route("/v1/tasks/{taskId}/turns/{turnId}", "GET", "get_task"),
        route("/v1/tasks/{taskId}/turns/{turnId}/cancel", "POST", "cancel_turn"),
        Route("/v1/tasks/{taskId}/turns/{turnId}/events", events, methods=["GET"]),
    ]


def _names(request: Request) -> dict[str, str]:
    return {"task_id": request.path_params["taskId"], "turn_id": request.path_params["turnId"]}
