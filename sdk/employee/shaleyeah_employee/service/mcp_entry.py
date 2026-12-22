"""The employee as an MCP server, so that any current MCP chat client can talk to it.

Only protocol 2026-07-28 is served. Each request stands alone and carries its own sign-in, so
there is no transport session to steal or to lose in a restart.
"""

from __future__ import annotations

import contextlib
import json
from typing import Any

import mcp_types as types
from mcp.server.lowlevel import Server
from mcp.server.transport_security import TransportSecuritySettings
from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import BaseRoute

from .conversations import EmployeeService, ServiceError
from .operations import OPERATIONS, perform

PROTOCOL = "2026-07-28"
_MAX_BODY = 65_536
# Long enough for most answers, short enough for a chat client's own limit.
_DEFAULT_WAIT = 25


def _result(value: dict[str, Any], *, error: bool = False) -> types.CallToolResult:
    text = value.get("reply") or json.dumps(value, ensure_ascii=False)
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=text)], structured_content=value, is_error=error
    )


def create_mcp_application(
    service: EmployeeService, name: str, version: str, routes: list[BaseRoute]
) -> Starlette:
    async def list_tools(ctx, params) -> types.ListToolsResult:
        return types.ListToolsResult(
            tools=[
                types.Tool(
                    name=tool,
                    description=operation.description,
                    input_schema=operation.schema,
                    annotations=types.ToolAnnotations(
                        read_only_hint=operation.read_only, destructive_hint=False
                    ),
                )
                for tool, operation in OPERATIONS.items()
            ]
        )

    async def call_tool(ctx, params) -> types.CallToolResult:
        given = dict(params.arguments or {})
        if params.name == "send_message":
            given.setdefault("waitSeconds", _DEFAULT_WAIT)
        try:
            return _result(await perform(service, ctx.request.state.caller, params.name, given))
        except ServiceError as error:
            return _result({"error": error.code}, error=True)

    @contextlib.asynccontextmanager
    async def lifespan(_):
        try:
            yield {}
        finally:
            await service.close()

    server = Server(
        name, version=version, on_list_tools=list_tools, on_call_tool=call_tool, lifespan=lifespan
    )
    return server.streamable_http_app(
        json_response=True,
        stateless_http=True,
        max_request_body_size=_MAX_BODY,
        custom_starlette_routes=routes,
        # AccessMiddleware has already checked the host and origin, more strictly.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )


class CurrentProtocolOnly:
    """The library would also serve older protocol versions, which use long-lived sessions."""

    def __init__(self, app: Any):
        self.app = app

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] == "http" and scope["path"] == "/mcp":
            sent = [value for key, value in scope["headers"] if key.lower() == b"mcp-protocol-version"]
            if sent != [PROTOCOL.encode()]:
                error = {
                    "code": types.UNSUPPORTED_PROTOCOL_VERSION,
                    "message": "Unsupported protocol version",
                    "data": {"supported": [PROTOCOL]},
                }
                refused = JSONResponse({"jsonrpc": "2.0", "id": None, "error": error}, 400)
                return await refused(scope, receive, send)
        return await self.app(scope, receive, send)
