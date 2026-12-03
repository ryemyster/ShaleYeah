"""Test-only HTTP transport adapter over a real, separate MCP stdio process.

This exercises installed client schemas/protocol and the executing peer without opening
a listener. It does not qualify deployed HTTP access policy or a production transport.
"""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from unittest.mock import patch
from urllib.parse import urlsplit

import httpx2


@asynccontextmanager
async def stdio_peer(command, *, token, env=None, mode="stdio", endpoint=None):
    if mode not in {"stdio", "http"}:
        raise ValueError("qualification_transport")
    if mode == "http":
        try:
            target = urlsplit(endpoint)
            allowed = (
                target.scheme == "http"
                and target.hostname == "127.0.0.1"
                and target.port is not None
                and 0 < target.port < 65536
                and target.path == "/mcp"
                and not target.username
                and not target.password
                and not target.query
                and not target.fragment
            )
        except (TypeError, ValueError):
            allowed = False
        if not allowed:
            raise ValueError("qualification_transport")
        # Model mocks are injected separately. MCP HTTP keeps the installed
        # client's real transport and never starts or patches a stdio peer.
        yield
        return
    process = await asyncio.create_subprocess_exec(
        *command,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        # A structured result also has a text encoding; allow both within the
        # installed client's independently enforced one-MiB response budget.
        limit=2_097_152,
        env={**os.environ, **(env or {})},
    )
    lock = asyncio.Lock()

    async def respond(request):
        if request.headers.get("authorization") != "Bearer " + token:
            return httpx2.Response(401)
        if request.method != "POST":
            return httpx2.Response(405)
        message = json.loads(request.content)
        async with lock:
            process.stdin.write(json.dumps(message).encode() + b"\n")
            await process.stdin.drain()
            if "id" not in message:
                return httpx2.Response(202)
            while True:
                line = await asyncio.wait_for(process.stdout.readline(), 15)
                if not line:
                    raise RuntimeError("MCP stdio peer stopped")
                response = json.loads(line)
                if response.get("id") == message["id"]:
                    return httpx2.Response(
                        200, json=response, headers={"mcp-protocol-version": "2026-07-28"}
                    )

    original = httpx2.AsyncClient

    class FixtureClient(original):
        def __init__(self, *args, **kwargs):
            kwargs.setdefault("transport", httpx2.MockTransport(respond))
            super().__init__(*args, **kwargs)

    try:
        with patch("httpx2.AsyncClient", FixtureClient):
            yield
    finally:
        if process.returncode is None:
            process.terminate()
            try:
                await asyncio.wait_for(process.wait(), 5)
            except TimeoutError:
                process.kill()
                await process.wait()
