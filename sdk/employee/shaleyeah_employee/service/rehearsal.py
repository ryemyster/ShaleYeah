"""Set up a role's service on this machine for its own tests, from private files as an operator would.

Use it with `scripted_models`. It writes the files that the service guide describes, so a test also
shows that those files are enough.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import socket
from collections.abc import AsyncIterator, Callable, Mapping
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_urlsafe
from typing import Any

import mcp_types
import uvicorn
from mcp.server.lowlevel import Server
from shaleyeah_mcp import MCPClientConfig, describe_tools, tool_digest

from .conversations import Caller, EmployeeService


def private_file(file: Path, value: Any) -> str:
    """Write text or JSON that only this user can read."""
    file.write_text(value if isinstance(value, str) else json.dumps(value))
    file.chmod(0o600)
    return str(file)


def soon(hours: float = 1) -> str:
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat()


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Rehearsal:
    """One task and one person who may discuss it. Change `task` and call `save` to change a right."""

    def __init__(self, root: Path, task: Mapping[str, Any], *, person: str = "reviewer.jane"):
        self.root, self.person, self.token = root, person, token_urlsafe(32)
        self.port = free_port()
        self.task_id = task["scope"]["taskId"]
        self.task: dict[str, Any] = {
            "assignment": dict(task), "people": [person], "expiresAt": soon(), "revoked": False,
            "sources": {
                "usagePolicies": [{"id": "policy.operator-data", "version": "r1"}],
                "accessClassifications": ["restricted"],
                "retentionExpiresAt": soon(),
            },
        }

    def policy(self, **budget: int) -> dict[str, Any]:
        return {
            "version": "0.1.0",
            "contextPolicy": {"id": "policy.employee-context", "version": "r1"},
            "budget": {"maxItems": 16, "maxBytes": 131072, "maxTokens": 32000, **budget},
            "reservedTokens": 2048, "maxCountCalls": 40, "maxRecords": 512, "maxRecordBytes": 131072,
            "maxSourceAgeSeconds": 86400,
            "retention": {"policy": {"id": "policy.retention", "version": "r1"}, "seconds": 3600},
            "ranking": {"id": "lexical", "version": "1"},
        }

    def save(self, settings: Mapping[str, Any] | None = None, **budget: int) -> str:
        """Write every file and return the service settings, with these changes."""
        write = lambda name, value: private_file(self.root / name, value)  # noqa: E731
        address = f"127.0.0.1:{self.port}"
        return write("service.json", {
            "version": "0.1.0", "bind": {"host": "127.0.0.1", "port": self.port},
            "allowedHosts": [address], "allowedOrigins": [],
            "stateDirectory": str(self.root / "service-state"),
            "auditFile": str(self.root / "service-audit.jsonl"),
            "contextPolicyFile": write("context-policy.json", self.policy(**budget)),
            "tasksFile": write("tasks.json", {"version": "0.1.0", "tasks": [self.task]}),
            "signIn": {"mode": "local", "people": {self.person: "file:" + write("person-token", self.token)}},
            **(settings or {}),
        })

    async def ask(self, service: EmployeeService, text: str) -> dict[str, Any]:
        """One finished turn, as this person."""
        caller = Caller(self.person)
        turn = await service.send(caller, self.task_id, text)
        return await service.wait(caller, self.task_id, turn["turnId"], 30)


class OwnerServer:
    """An MCP server that an owner already runs, with one read-only tool, on this machine."""

    def __init__(self, name: str, tool: str, answer: Callable[[dict[str, Any]], dict[str, Any]]):
        self.name, self.tool, self.answer = name, tool, answer
        self.token, self.calls = token_urlsafe(32), []
        self.description = f"Look something up in {name}"
        self.url = ""

    @contextlib.asynccontextmanager
    async def running(self) -> AsyncIterator[OwnerServer]:
        async def listed(ctx: Any, params: Any) -> mcp_types.ListToolsResult:
            schema = {"type": "object", "properties": {"query": {"type": "string"}},
                      "required": ["query"], "additionalProperties": False}
            tool = mcp_types.Tool(name=self.tool, description=self.description, input_schema=schema)
            return mcp_types.ListToolsResult(tools=[tool])

        async def called(ctx: Any, params: Any) -> mcp_types.CallToolResult:
            self.calls.append((params.arguments, ctx.request.headers["authorization"]))
            return mcp_types.CallToolResult(content=[], structured_content=self.answer(params.arguments))

        server = Server(self.name, version="1", on_list_tools=listed, on_call_tool=called)
        application = server.streamable_http_app(json_response=True, stateless_http=True)
        port = free_port()
        self.url = f"http://127.0.0.1:{port}/mcp"
        config = uvicorn.Config(application, host="127.0.0.1", port=port, log_level="error")
        running = uvicorn.Server(config)
        job = asyncio.create_task(running.serve())
        while not running.started:
            await asyncio.sleep(0.01)
        try:
            yield self
        finally:
            running.should_exit = True
            await job

    async def attachment(self, root: Path, alias: str, **changes: Any) -> dict[str, Any]:
        """The entry that an owner writes after looking at the tool. Needs the server to run."""
        connection = MCPClientConfig(endpoint=self.url, credential=self._token, allow_loopback_http=True)
        (tool,) = await describe_tools(connection)
        qualification = {"id": f"review.{alias}", "revision": "r1", "expiresAt": soon()}
        return {
            "alias": alias, "endpoint": self.url, "profile": "mcp-2026-07-28-http-bearer",
            "credentialRef": "file:" + private_file(root / f"{alias}-token", self.token),
            "enabled": True, "required": False, "expiresAt": soon(), "taskIds": None,
            "limits": {"timeoutSeconds": 10, "maxCallsPerTurn": 4, "maxResultBytes": 4096},
            "tools": [{"name": tool.name, "digest": tool_digest(tool), "effect": "read",
                       "qualification": qualification}],
            **changes,
        }

    async def _token(self) -> str:
        return self.token


def attachments(root: Path, owner: Mapping[str, str], *entries: dict[str, Any]) -> str:
    """Write the owner's list of attached servers and return its file."""
    value = {"version": "0.1.0", "revision": "r1", "owner": dict(owner), "servers": list(entries)}
    return private_file(root / "tools.json", value)
