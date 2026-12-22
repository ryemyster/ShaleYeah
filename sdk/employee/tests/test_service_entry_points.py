"""MCP and HTTP are two doors to the same service: same answers, same records, same audit."""

import asyncio
import contextlib
import json
import re

import httpx
import httpx2
import pytest
from mcp.client import Client
from mcp.client.streamable_http import streamable_http_client
from service_fixture import FixtureHost, service

from shaleyeah_employee.service.access import LocalTokens
from shaleyeah_employee.service.application import create_application

TASK = "task.reporter"
TOKENS = {"geologist.jane": "local-token-for-jane-0123456789abcdef",
          "geologist.omar": "local-token-for-omar-0123456789abcdef"}
VERSION = "2026-07-28"


@contextlib.asynccontextmanager
async def running(root, host=None):
    """The whole application, as a deployment would serve it, without a network."""
    employee, host, audit = service(root, host)

    async def resolve(reference):
        return TOKENS[reference]

    app = create_application(
        employee,
        name="geologist",
        verifier=LocalTokens({name: name for name in TOKENS}, resolve),
        allowed_hosts=["service.example"],
    )
    async with app.app.app.router.lifespan_context(app.app.app):
        yield app, host, audit


def http(app, person="geologist.jane"):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://service.example",
        headers={"authorization": f"Bearer {TOKENS[person]}"},
        timeout=30,
    )


@contextlib.asynccontextmanager
async def mcp(app, person="geologist.jane"):
    """A generic MCP client: nothing in it knows this project."""
    async with httpx2.AsyncClient(
        transport=httpx2.ASGITransport(app=app),
        headers={"authorization": f"Bearer {TOKENS[person]}"},
        timeout=30,
    ) as client:
        transport = streamable_http_client("http://service.example/mcp", http_client=client)
        async with Client(transport, mode=VERSION) as session:
            yield session


async def sse(client, url, **headers):
    events = []
    async with client.stream("GET", url, headers=headers) as response:
        assert response.status_code == 200, await response.aread()
        assert response.headers["content-type"].startswith("text/event-stream")
        item = {}
        async for line in response.aiter_lines():
            name, _, value = line.partition(": ")
            if name in ("id", "event", "data"):
                item[name] = value
            elif not line and item:
                events.append((int(item["id"]), item["event"], json.loads(item["data"])))
                item = {}
    return events


def neutral(value):
    """Remove what must differ between two runs: random IDs and times."""
    text = re.sub(r"turn-[0-9a-f]{32}", "turn-ID", json.dumps(value, sort_keys=True))
    return json.loads(re.sub(r'"\d{4}-\d\d-\d\dT[^"]+"', '"TIME"', text))


async def through_http(root):
    async with running(root) as (app, _, audit), http(app) as client:
        answers = []
        for text in ("check the log", "what did I ask?", "approve this for me"):
            sent = await client.post(f"/v1/tasks/{TASK}/messages", json={"text": text, "waitSeconds": 20})
            assert sent.status_code == 200, sent.text
            answers.append(sent.json())
        status = (await client.get(f"/v1/tasks/{TASK}")).json()
        reviews = (await client.get(f"/v1/tasks/{TASK}/reviews")).json()
        return neutral([answers, status, reviews]), neutral(audit)


async def through_mcp(root):
    async with running(root) as (app, _, audit), mcp(app) as client:
        async def call(name, **arguments):
            result = await client.call_tool(name, {"taskId": TASK, **arguments})
            assert not result.is_error, result.content
            return result.structured_content

        answers = [
            await call("send_message", text=text, waitSeconds=20)
            for text in ("check the log", "what did I ask?", "approve this for me")
        ]
        return neutral([answers, await call("get_task"), await call("list_reviews")]), neutral(audit)


@pytest.mark.asyncio
async def test_the_same_conversation_is_identical_through_both_doors(tmp_path):
    by_http, http_audit = await through_http(tmp_path / "http")
    by_mcp, mcp_audit = await through_mcp(tmp_path / "mcp")
    assert by_http == by_mcp
    assert http_audit == mcp_audit
    answers, status, reviews = by_http
    assert answers[1]["reply"] == "Before this you asked: check the log"
    assert (answers[2]["status"], answers[2]["code"]) == ("review-required", "approval_required")
    assert len(status["turns"]) == 3 and reviews["items"][0]["reviewId"] == "review-1"


@pytest.mark.asyncio
async def test_a_generic_mcp_client_finds_only_conversation_tools(tmp_path):
    async with running(tmp_path) as (app, host, _), mcp(app) as client:
        tools = {tool.name: tool for tool in (await client.list_tools()).tools}
        assert set(tools) == {"list_tasks", "send_message", "get_task", "cancel_turn", "list_reviews"}
        for name, tool in tools.items():
            assert tool.input_schema["additionalProperties"] is False
            assert tool.annotations.read_only_hint is (name not in {"send_message", "cancel_turn"})
        for arguments in (
            {"taskId": TASK, "text": "save it", "approve": True},
            {"taskId": TASK, "text": "save it", "grantId": "g"},
            {"taskId": TASK, "text": 5},
            {"taskId": TASK},
        ):
            refused = await client.call_tool("send_message", arguments)
            assert refused.is_error and refused.structured_content == {"error": "invalid_request"}
        unknown = await client.call_tool("approve_review", {"taskId": TASK})
        assert unknown.is_error
        assert host.employees[TASK].requests == [] and host.employees[TASK].saved == []
        tasks = (await client.call_tool("list_tasks", {})).structured_content
        assert tasks == {"tasks": [{"taskId": TASK, "outcome": "Fixture"}]}


@pytest.mark.asyncio
async def test_a_long_turn_can_be_polled_and_cancelled_from_a_chat_client(tmp_path):
    host = FixtureHost(tmp_path)
    worker = host.employees[TASK]
    worker.release = asyncio.Event()
    async with running(tmp_path, host) as (app, _, _), mcp(app) as client:
        sent = await client.call_tool("send_message", {"taskId": TASK, "text": "slow", "waitSeconds": 0})
        turn = sent.structured_content
        assert turn["status"] == "running"
        polled = await client.call_tool("get_task", {"taskId": TASK, "turnId": turn["turnId"]})
        assert polled.structured_content["status"] == "running"
        await worker.waiting.wait()
        stopped = await client.call_tool("cancel_turn", {"taskId": TASK, "turnId": turn["turnId"]})
        assert stopped.structured_content["status"] == "cancelled"


@pytest.mark.asyncio
async def test_http_streams_steps_and_resumes_after_a_dropped_connection(tmp_path):
    async with running(tmp_path) as (app, _, _), http(app) as client:
        sent = await client.post(f"/v1/tasks/{TASK}/messages", json={"text": "check the log"})
        assert sent.status_code == 202 and sent.json()["status"] == "running"
        url = f"/v1/tasks/{TASK}/turns/{sent.json()['turnId']}/events"
        events = await sse(client, url)
        assert [(number, kind) for number, kind, _ in events] == [
            (1, "tool"), (2, "tool"), (3, "message"), (4, "done")]
        assert events[-1][2]["turn"]["reply"] == "The log starts at 0 FT."
        assert await sse(client, url, **{"last-event-id": "3"}) == events[3:]
        turn = await client.get(url.removesuffix("/events"))
        assert turn.json()["status"] == "completed"


@pytest.mark.asyncio
async def test_refusals_have_the_right_status_and_reach_no_model(tmp_path):
    async with running(tmp_path) as (app, host, audit):
        async with http(app, "geologist.omar") as omar:
            assert (await omar.post(f"/v1/tasks/{TASK}/messages", json={"text": "hi"})).status_code == 403
            assert (await omar.get(f"/v1/tasks/{TASK}")).json() == {"error": "access_denied"}
        async with mcp(app, "geologist.omar") as omar:
            denied = await omar.call_tool("send_message", {"taskId": TASK, "text": "hi"})
            assert denied.is_error and denied.structured_content == {"error": "access_denied"}
        async with http(app) as jane:
            messages = f"/v1/tasks/{TASK}/messages"
            for body in (b"not json", b"[]", b'{"text":"x","approve":true}', b'{"text":""}', b"{}"):
                assert (await jane.post(messages, content=body)).status_code == 400
            assert (await jane.post(messages, content=b'{"text":"' + b"x" * 70_000)).status_code == 413
            assert (await jane.get(f"/v1/tasks/{TASK}/turns/turn-unknown")).status_code == 404
            assert (await jane.get("/v1/approve")).status_code == 404
            assert (await jane.put(messages)).status_code == 405
        anonymous = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://service.example")
        async with anonymous as client:
            for path in ("/mcp", "/v1/tasks", messages):
                assert (await client.post(path, json={})).status_code == 401
        assert all(worker.requests == [] for worker in host.employees.values())
        assert sum(event["decision"] == "deny" for event in audit) == 6


@pytest.mark.asyncio
async def test_only_the_current_mcp_protocol_is_served(tmp_path):
    initialize = {
        "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": "2025-11-25", "capabilities": {},
                   "clientInfo": {"name": "old", "version": "1"}},
    }
    accept = {"accept": "application/json, text/event-stream"}
    async with running(tmp_path) as (app, _, _), http(app) as client:
        for headers in (
            {}, {"mcp-protocol-version": "2025-11-25"}, {"mcp-protocol-version": "2024-11-05"},
            [("mcp-protocol-version", VERSION), ("mcp-protocol-version", "2025-11-25")],
        ):
            sent = [*accept.items(), *(headers.items() if isinstance(headers, dict) else headers)]
            refused = await client.post("/mcp", json=initialize, headers=sent)
            assert refused.status_code == 400
            assert refused.json()["error"]["data"]["supported"] == [VERSION]
            assert "mcp-session-id" not in refused.headers
        for method in ("GET", "DELETE"):
            response = await client.request(method, "/mcp", headers={**accept, "mcp-protocol-version": VERSION})
            assert response.status_code == 405
