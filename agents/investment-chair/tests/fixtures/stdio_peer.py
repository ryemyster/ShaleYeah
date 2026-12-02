"""Test-only HTTP transport adapter over a real, separate MCP stdio process.

This exercises installed client schemas/protocol and the executing peer without opening
a listener. It does not qualify deployed HTTP access policy or a production transport.
"""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from unittest.mock import patch

import httpx2


@asynccontextmanager
async def stdio_peer(command, *, token, env=None):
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
