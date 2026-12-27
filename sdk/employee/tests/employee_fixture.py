"""A small employee with a scripted model, for conversation and service tests.

The model is reached through the real Gemini adapter with an offline transport. `script` maps
words in the latest user message to what the model does next.
"""

import asyncio
import json
from secrets import token_urlsafe

import httpx
from google.adk.tools import FunctionTool
from shaleyeah_mcp import MCPClientConfig
from test_models import configuration

from shaleyeah_employee.agent import build_agent
from shaleyeah_employee.context import LOOK_AGAIN
from shaleyeah_employee.models import native_adapter, parse_reference_config
from shaleyeah_employee.native import EmployeeRuntime


class FixtureEmployee:
    def __init__(self):
        self.key, self.token = token_urlsafe(32), token_urlsafe(32)
        self.requests, self.saved = [], []
        self.release = None  # Set to an Event to hold the model until it is released.
        self.waiting = asyncio.Event()
        self.bindings = None  # Extra MCP tools, as a role package would pass them on.
        self.skills = None  # Procedures, as a role package would install them.
        self.before_reply, self.repeat = None, 1
        self.result = None  # What reading the log returns, instead of the usual answer.

    async def _respond(self, request):
        assert request.headers["x-goog-api-key"] == self.key
        payload = json.loads(request.content)
        if "countTokens" in str(request.url):
            return httpx.Response(200, json={"totalTokens": 400})
        self.requests.append(payload)
        if self.release is not None:
            self.waiting.set()
            await self.release.wait()
        return httpx.Response(200, json=self._reply(payload["contents"]))

    def _reply(self, contents):
        part = contents[-1]["parts"][-1]
        text = part.get("text", "").removesuffix(LOOK_AGAIN)
        if text.startswith("use "):
            self._chosen = text.split(" ", 2)[1:]
            self._left = self.repeat
        if text.startswith("use ") or ("functionResponse" in part and getattr(self, "_left", 0)):
            if self.before_reply:
                self.before_reply()
            self._left -= 1
            name, arguments = self._chosen
            given = json.loads(arguments)
            if self.repeat > 1:
                given["depth"] += self._left  # The same call again would be stopped as a loop.
            parts = [{"functionCall": {"name": name, "args": given}}]
        elif "functionResponse" in part:
            parts = [{"text": "The log starts at 0 FT."}]
        elif "check the log" in text:
            parts = [{"functionCall": {"name": "read_log", "args": {"source": "evidence.log"}}}]
        elif "approve" in text:
            parts = [{"functionCall": {"name": "save_finding", "args": {"review": "r1"}}}]
        elif "what did I ask" in text:
            asked = [item["parts"][0].get("text", "") for item in contents if item["role"] == "user"]
            parts = [{"text": "Before this you asked: " + (asked[-2] if len(asked) > 2 else "nothing")}]
        elif "leak" in text:
            parts = [{"text": "The key is " + self.key}]
        else:
            parts = [{"text": "Noted: " + text}]
        return {"candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": "STOP"}]}

    def agent(self, config, *, backend_config=None, **runtime):
        context_hooks = runtime.get("context_hooks")

        async def read_log(source: str) -> dict:
            """Read the approved log."""
            return self.result or {"structuredContent": {"first": 0, "path": "/private/data-room/" + source}}

        async def save_finding(review: str) -> dict:
            """Save a reviewed finding."""
            self.saved.append(review)
            return {"stored": True}

        attached = self.bindings.toolsets(context_hooks.catalog.scope, runtime["events"]) if self.bindings else ()
        return build_agent(
            config,
            runtime,
            name="reporter",
            instruction="Answer from the task's evidence",
            tools=[
                read_log,
                FunctionTool(save_finding, require_confirmation=True),
                *attached,
                *([self.skills] if self.skills else ()),
            ],
        )

    def native(self):
        """The offline model and its key, as a host would supply the real ones."""

        async def key(owner, reference, purpose):
            return self.key

        return {
            "resolve_credential": key,
            "adapter_factory": lambda profile, secret: native_adapter(
                profile, secret, transport=httpx.MockTransport(self._respond)
            ),
        }

    async def open(self, catalog):
        async def token():
            return self.token

        return await EmployeeRuntime.open(
            catalog,
            parse_reference_config(configuration()),
            agent_factory=self.agent,
            app_prefix="reporter",
            backend_config=MCPClientConfig(
                endpoint="https://fixture.invalid/mcp", credential=token
            ),
            credential_guard=token,
            **self.native(),
        )
