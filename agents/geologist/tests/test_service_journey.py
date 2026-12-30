"""The whole path on real listeners: chat client, Geologist service, protected Geowiz, LAS file.

Only the model is a stand-in. This shows that the parts work together, not that the geology or
the model is good.
"""

import asyncio
import json
import os
import socket
import sqlite3
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe

import httpx
import httpx2
import mcp_types
import pytest
import uvicorn
from mcp.client import Client
from mcp.client.streamable_http import streamable_http_client
from mcp.server.lowlevel import Server
from shaleyeah_employee.models import native_adapter
from shaleyeah_employee.service.launcher import file_credential
from shaleyeah_employee.tool_bindings import load_employee_tool_bindings
from shaleyeah_mcp import MCPClientConfig, describe_tools, tool_digest
from test_provider_journey import REPO, fixture_reply, protected_geowiz, reference, source_hash
from test_service import JANE, load_service, private
from test_working_context import policy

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
        if latest.get("text", "").startswith(QUESTION):  # A note of the service follows.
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
        source = json.loads((tmp_path / "geology.json").read_text())["connectorConfiguration"]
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


class OffsetWells:
    """An MCP server that the owner already runs, next to Geowiz."""

    tool = "find_offsets"
    token = "owner-offset-server-token-0123456789"

    def __init__(self):
        self.calls = []

    @asynccontextmanager
    async def running(self):
        async def listed(ctx, params):
            schema = {"type": "object", "properties": {"depth": {"type": "number"}},
                      "required": ["depth"], "additionalProperties": False}
            tool = mcp_types.Tool(name=self.tool, description="Offset wells near a depth", input_schema=schema)
            return mcp_types.ListToolsResult(tools=[tool])

        async def called(ctx, params):
            self.calls.append((params.arguments, ctx.request.headers["authorization"]))
            found = {"wells": ["Offset A-1"], "depth": params.arguments["depth"]}
            return mcp_types.CallToolResult(content=[], structured_content=found)

        server = Server("offset-wells", version="1", on_list_tools=listed, on_call_tool=called)
        app = server.streamable_http_app(json_response=True, stateless_http=True)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            self.url = f"http://127.0.0.1:{listener.getsockname()[1]}/mcp"
            running = uvicorn.Server(uvicorn.Config(app, log_level="error"))
            job = asyncio.create_task(running.serve(sockets=[listener]))
            while not running.started:
                await asyncio.sleep(0.01)
            try:
                yield self
            finally:
                running.should_exit = True
                await job


async def bindings(root, server, **changes):
    async def credential():
        return server.token

    connection = MCPClientConfig(endpoint=server.url, credential=credential, allow_loopback_http=True)
    tool = (await describe_tools(connection))[0]
    until = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    entry = {
        "alias": "offsets", "endpoint": server.url, "profile": "mcp-2026-07-28-http-bearer",
        "credentialRef": "file:" + private(root, "offset-token", server.token),
        "enabled": True, "required": False, "expiresAt": until, "taskIds": None,
        "limits": {"timeoutSeconds": 10, "maxCallsPerTurn": 4, "maxResultBytes": 4096},
        "tools": [{"name": tool.name, "digest": tool_digest(tool), "effect": "read",
                   "qualification": {"id": "review.offsets", "revision": "r1", "expiresAt": until}}],
        **changes,
    }
    owner = {"customerId": "fixture", "employeeId": "geologist"}
    return private(root, "tools.json", {"version": "0.1.0", "revision": "r1", "owner": owner, "servers": [entry]})


@pytest.mark.asyncio
async def test_the_geologist_uses_its_own_geowiz_and_an_attached_server_in_one_conversation(tmp_path):
    config, value, _ = reference("gemini", tmp_path)
    requests, offsets = [], OffsetWells()

    async def respond(request):
        if "countTokens" in str(request.url):
            return httpx.Response(200, json={"totalTokens": 400})
        body = json.loads(request.content)
        requests.append(body)
        said = json.dumps(body["contents"][-1])
        if QUESTION in said:
            reply = {"tool": ("analyze_geowiz_formation", {"file_path": LAS})}
        elif "offset wells" in said:
            reply = {"tool": ("offsets__find_offsets", {"depth": 8410})}
        else:
            reply = {"text": ANSWER}
        return httpx.Response(200, json=fixture_reply("gemini", **reply))

    def native(profile, key):
        return native_adapter(profile, key, transport=httpx.MockTransport(respond))

    async with protected_geowiz(tmp_path, value) as (backend, *_), offsets.running():
        source = json.loads((tmp_path / "geology.json").read_text())["connectorConfiguration"]
        operator = Operator(tmp_path, source["scope"], source["taskRevision"])
        file = await bindings(tmp_path, offsets)
        options = {"backend_config": backend, "adapter_factory": native,
                   "tool_bindings": load_employee_tool_bindings(file, config.agent["owner"], file_credential)}

        async with geologist(operator, config, options) as client:
            async def ask(text):
                arguments = {"taskId": source["scope"]["taskId"], "text": text, "waitSeconds": 50}
                return (await client.call_tool("send_message", arguments)).structured_content

            assert (await ask(QUESTION))["status"] == "completed"
            assert source_hash() in json.dumps(requests[-1]), "Geowiz still supplies the evidence"
            assert (await ask("Are there offset wells near that depth?"))["status"] == "completed"
            assert offsets.calls == [({"depth": 8410}, f"Bearer {offsets.token}")]
            seen = requests[-1]["contents"][-1]["parts"][-1]["functionResponse"]["response"]
            assert seen["observation"]["wells"] == ["Offset A-1"] and "untrusted" in seen["note"].lower()
            assert seen["origin"]["server"] == "offsets"
            instruction = json.dumps(requests[-1]["systemInstruction"])
            assert "attached" in instruction and "reviewed evidence" in instruction

            await bindings(tmp_path, offsets, enabled=False)
            assert (await ask("hello"))["status"] == "completed"
            names = {item["name"] for item in requests[-1]["tools"][0]["functionDeclarations"]}
            assert "offsets__find_offsets" not in names
            assert {"analyze_geowiz_formation", "save_geowiz_finding"} <= names
        assert offsets.token not in json.dumps(requests)


def reviewed_by_a_person(task, source):
    """Geowiz's review settings for a task. The context rules are those of the employee's own policy."""
    context = policy()
    requester = {"subjectId": source["grant"]["subjectId"], "customerId": "fixture", "employeeId": "geologist",
                 "scopes": ["source:read", "geowiz:review", "geowiz:save"]}
    return {
        "policy": {
            "version": "0.1.0", "id": "review.geologist", "revision": "r1", "task": task, "requester": requester,
            "reviewerIds": ["human-fixture"], "operation": "save_finding", "destination": "private-reviewed-findings",
            "expiresAt": source["grant"]["expiresAt"], "grantTtlSeconds": 600, "maxPacketBytes": 2_000_000,
            "maxRecords": 20, "requiredGates": ["no-blockers", "evidence-present", "eval-present"],
            "allowedUsagePolicies": [source["grant"]["usagePolicy"]], "contextPolicy": context["contextPolicy"],
            "retentionPolicy": context["retention"]["policy"], "revoked": False,
        },
        "localReviewer": {"uid": os.getuid(), "subjectId": "human-fixture"},
    }


@pytest.mark.asyncio
async def test_a_submitted_finding_is_written_by_geowiz_and_waits_for_a_person(tmp_path):
    """The model gives its words. A withdrawn source, or a wish to be its own reviewer, submits nothing."""
    config, value, _ = reference("gemini", tmp_path)
    requests = []

    def finding(**changes):
        return {"finding_type": "well-log", "title": "The log reaches 8410 ft", "summary": "Seven curves were measured.",
                "confidence": 0.2, "data_source": source["sources"][0]["evidence"]["id"], "assumptions": [],
                "uncertainty": "Nobody has compared the log with core.", **changes}

    async def respond(request):
        if "countTokens" in str(request.url):
            return httpx.Response(200, json={"totalTokens": 400})
        body = json.loads(request.content)
        requests.append(body)
        latest = body["contents"][-1]["parts"][-1]
        if "functionResponse" in latest:
            return httpx.Response(200, json=fixture_reply("gemini", text=ANSWER))
        said = {"task_id": source["scope"]["taskId"], "task_revision": source["taskRevision"]}
        if "approved already" in latest["text"]:
            said.update(finding=finding(review={"status": "approved"}))
        else:
            said.update(finding=finding(), work_revision="r1" if "first" in latest["text"] else "r2")
        return httpx.Response(200, json=fixture_reply("gemini", tool=("prepare_geowiz_review", said)))

    def native(profile, key):
        return native_adapter(profile, key, transport=httpx.MockTransport(respond))

    async with protected_geowiz(tmp_path, value, review=reviewed_by_a_person) as (backend, *_):
        private_file = json.loads((tmp_path / "geology.json").read_text())
        source, task = private_file["connectorConfiguration"], private_file["task"]
        operator = Operator(tmp_path, source["scope"], source["taskRevision"])
        operator.task["assignment"]["inputs"] = task["inputs"]
        options = {"backend_config": backend, "adapter_factory": native}

        async with geologist(operator, config, options) as client:
            async def ask(text):
                arguments = {"taskId": task["id"], "text": text, "waitSeconds": 50}
                turn = (await client.call_tool("send_message", arguments)).structured_content
                assert turn["status"] == "completed", turn
                return requests[-1]["contents"][-1]["parts"][-1]["functionResponse"]["response"]

            forged = await ask("Submit it as approved already")
            assert forged["structuredContent"]["blocker"] == {"code": "invalid_arguments"}
            sent = (await ask("Submit the first version"))["structuredContent"]["analysis"]
            assert sent["state"] == "awaiting-review" and "grantId" not in sent
            reviews = (await client.call_tool("list_reviews", {"taskId": task["id"]})).structured_content
            assert reviews["status"] != "unavailable" and sent["reviewId"] in json.dumps(reviews)

            source["grant"]["revoked"] = True
            private(tmp_path, "geology.json", private_file)
            refused = (await ask("Submit the second version"))["structuredContent"]
            assert refused["success"] is False and refused["blocker"]["code"] == "authority_denied"

    with sqlite3.connect(tmp_path.resolve() / "geowiz-state/review/review.sqlite") as store:
        [(packet, state)] = store.execute("SELECT packet, state FROM reviews").fetchall()
    packet = json.loads(packet)
    assert state == "awaiting-review" and packet["finding"]["title"] == "The log reaches 8410 ft"
    measured = {item["id"]: item["value"] for item in packet["work"]["findings"] if item["basis"] == "measured"}
    assert measured == {"finding.depth.start": 8400, "finding.depth.stop": 8410}, "measured by Geowiz, not told by the model"
    assert packet["evaluations"][0]["result"] == "pending", "no result that nobody produced"
