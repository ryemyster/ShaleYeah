"""A small real MCP server on loopback, standing in for one that an owner already runs."""

import asyncio
import contextlib
import socket

import mcp_types as types
import uvicorn
from mcp.server.lowlevel import Server


class ToolServer:
    def __init__(self, tools, token="owner-server-token-0123456789"):
        self.tools, self.token = dict(tools), token
        self.calls, self.lists, self.authorizations = [], 0, []
        self.received = []  # Everything each call sent us, for checks on what leaves the employee.
        self.reply = lambda name, arguments: {"echo": arguments}
        self.url = None

    async def _list(self, ctx, params):
        self.lists += 1
        self.authorizations.append(ctx.request.headers.get("authorization"))
        return types.ListToolsResult(tools=[
            types.Tool(name=name, description=text, input_schema=schema)
            for name, (text, schema) in self.tools.items()
        ])

    async def _call(self, ctx, params):
        self.calls.append((params.name, params.arguments))
        self.received.append(params.model_dump_json(by_alias=True) + str(dict(ctx.request.headers)))
        value = self.reply(params.name, params.arguments)
        if isinstance(value, types.CallToolResult):
            return value
        return types.CallToolResult(content=[], structured_content=value)

    @contextlib.asynccontextmanager
    async def running(self):
        server = Server("owner", version="1", on_list_tools=self._list, on_call_tool=self._call)
        app = server.streamable_http_app(json_response=True, stateless_http=True)

        async def guarded(scope, receive, send):
            headers = dict(scope.get("headers", ()))
            if scope["type"] == "http" and headers.get(b"authorization") != f"Bearer {self.token}".encode():
                await send({"type": "http.response.start", "status": 401, "headers": []})
                return await send({"type": "http.response.body", "body": b""})
            return await app(scope, receive, send)

        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        self.url = f"http://127.0.0.1:{listener.getsockname()[1]}/mcp"
        running = uvicorn.Server(uvicorn.Config(guarded, log_level="error"))
        job = asyncio.create_task(running.serve(sockets=[listener]))
        while not running.started:
            await asyncio.sleep(0.01)
        try:
            yield self
        finally:
            running.should_exit = True
            await job


NUMBER = {"type": "object", "properties": {"depth": {"type": "number"}}, "required": ["depth"],
          "additionalProperties": False}
