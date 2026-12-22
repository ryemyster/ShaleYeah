"""The whole path on real listeners: chat client, Geologist service, protected Geowiz, LAS file.

Only the model is a stand-in. This shows that the parts work together, not that the geology or
the model is good.
"""

import asyncio
import json
import socket
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe

import httpx
import httpx2
import pytest
import uvicorn
from mcp.client import Client
from mcp.client.streamable_http import streamable_http_client
from test_provider_journey import REPO, fixture_reply, protected_geowiz, reference, source_hash
from test_service import JANE, private
from test_working_context import policy

from app.model_provider import native_adapter
from app.service import load_service

LAS = str(REPO / "servers/geowiz/tests/sample-files/sample.las")
QUESTION, ANSWER = "What does the approved log cover?", "It runs to 8410 FT. The interpretation is unreviewed."


def scripted_model(requests):
    """Asks Geowiz about the log for the first question, then answers."""

    async def respond(request):
        if "countTokens" in str(request.url):
            return httpx.Response(200, json={"totalTokens": 400})
        body = json.loads(request.content)
        requests.append(body)
        latest = body["contents"][-1]["parts"][-1]
        if latest.get("text") == QUESTION:
            tool = ("analyze_geowiz_formation", {"file_path": LAS})
            return httpx.Response(200, json=fixture_reply("gemini", tool=tool))
        return httpx.Response(200, json=fixture_reply("gemini", text=ANSWER))

    return lambda profile, key: native_adapter(profile, key, transport=httpx.MockTransport(respond))


class Operator:
    """The private files of one Geologist deployment that shares its task with Geowiz."""

    def __init__(self, root, scope, revision):
        self.root = root
        task = json.loads((REPO / "contracts/fixtures/records.json").read_text())["task"]
        task.update(scope=scope, id=scope["taskId"], revision=revision, inputs=[])
        soon = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        self.token = token_urlsafe(32)
        self.sources = {
            "usagePolicies": [{"id": "policy.operator-data", "version": "r1"}],
            "accessClassifications": ["restricted"],
            "retentionExpiresAt": soon,
        }
        self.task = {"assignment": task, "people": [JANE.subject_id], "expiresAt": soon,
                     "revoked": False, "sources": self.sources}
        self.save()

    def save(self):
        return private(self.root, "tasks.json", {"version": "0.1.0", "tasks": [self.task]})

    def settings(self, port):
        limits = {"maxItems": 16, "maxBytes": 65536, "maxTokens": 16000}
        return private(self.root, "service.json", {
            "version": "0.1.0", "bind": {"host": "127.0.0.1", "port": port},
            "allowedHosts": [f"127.0.0.1:{port}"], "allowedOrigins": [],
            "stateDirectory": str(self.root / "state"), "auditFile": str(self.root / "service-audit.jsonl"),
            "contextPolicyFile": private(self.root, "policy.json", policy(budget=limits)),
            "tasksFile": self.save(),
            "signIn": {"mode": "local", "people": {
                JANE.subject_id: "file:" + private(self.root, "jane-token", self.token)}},
        })


@asynccontextmanager
async def geologist(operator, config, options):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    loaded = load_service(operator.settings(port), config, options)
    server = uvicorn.Server(uvicorn.Config(loaded.application, log_level="error", **loaded.listen))
    serving = asyncio.create_task(server.serve())
    while not server.started:
        await asyncio.sleep(0.01)
    try:
        async with httpx2.AsyncClient(
            headers={"authorization": f"Bearer {operator.token}"}, timeout=60
        ) as http:
            transport = streamable_http_client(f"http://127.0.0.1:{port}/mcp", http_client=http)
            async with Client(transport, mode="2026-07-28") as client:
                yield client
    finally:
        server.should_exit = True
        await serving


@pytest.mark.asyncio
async def test_a_chat_client_gets_an_answer_from_a_real_log_and_loses_it_with_the_source(tmp_path):
    config, value, keys = reference("gemini", tmp_path)
    requests = []
    async with protected_geowiz(tmp_path, value) as (backend, _, geowiz_audit, _):
        source = json.loads((tmp_path / "sources.json").read_text())
        operator = Operator(tmp_path, source["scope"], source["taskRevision"])
        task = source["scope"]["taskId"]
        options = {"backend_config": backend, "adapter_factory": scripted_model(requests)}

        async def call(client, tool, **arguments):
            result = await client.call_tool(tool, {"taskId": task, **arguments})
            assert not result.is_error, result.content
            return result.structured_content

        async with geologist(operator, config, options) as client:
            first = await call(client, "send_message", text=QUESTION, waitSeconds=50)
            assert (first["status"], first["reply"]) == ("completed", ANSWER), first
            evidence = json.dumps(requests[-1])
            assert source_hash() in evidence and "8410" in evidence
            second = await call(client, "send_message", text="Which unit is that in?", waitSeconds=50)
            assert second["status"] == "completed"
            assert QUESTION in json.dumps(requests[-1]) and ANSWER in json.dumps(requests[-1])
            # Geowiz has no review for this task, and the service says so instead of guessing.
            assert await call(client, "list_reviews") == {"status": "unavailable", "items": []}

        async with geologist(operator, config, options) as client:  # The same task after a restart.
            turns = (await call(client, "get_task"))["turns"]
            assert [turn["reply"] for turn in turns] == [ANSWER, ANSWER]
            operator.sources["usagePolicies"] = []
            operator.save()
            turns = (await call(client, "get_task"))["turns"]
            assert [(turn["reply"], turn["code"]) for turn in turns] == [(None, "access_denied")] * 2
            asked = len(requests)
            blocked = await call(client, "send_message", text="And now?", waitSeconds=50)
            assert blocked["status"] == "blocked" and len(requests) == asked

        ours = (tmp_path / "service-audit.jsonl").read_text()
        assert '"decision": "completed"' in ours and "analyze_formation" not in ours
        for secret in (*keys.values(), operator.token, QUESTION, ANSWER, LAS):
            assert secret not in ours and secret not in geowiz_audit.read_text()
