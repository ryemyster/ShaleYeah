import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import reporter_mcp

ITEM = {
    "summary": "The well shows no net pay.",
    "highlights": [{"source_id": "evidence.geology", "finding_id": "finding.net-pay"}],
}
WRITTEN = {
    "summary": ITEM["summary"],
    "highlights": [{"sourceId": "evidence.geology", "findingId": "finding.net-pay"}],
}
TASK = {"taskRef": {"id": "task.report", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"openPoints": {}}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_source_and_review_references(calls):
    tools = reporter_mcp.ReporterTools(BACKEND)
    result = await tools.check_report_sources("task.report", "r1")
    assert result["structuredContent"]["analysis"]["openPoints"] == {}
    assert "content" not in result, "the same result a second time, as text"
    await tools.read_report_inputs("task.report", "r1")
    await tools.read_report_source("evidence.geology", "r2", 20, 100)
    await tools.read_reviewed_work("task.report", "r1", "evidence.geology")
    await tools.draft_report("task.report", "r1", ITEM, "r3")
    await tools.report_review_status("review.report")
    await tools.report_review_status()
    await tools.release_report("review.report", "b" * 64, "grant.report")
    assert calls == [
        ("check_report_sources", TASK),
        ("read_report_inputs", TASK),
        (
            "read_report_source",
            {
                "sourceRef": {"id": "evidence.geology", "revision": "r2"},
                "offset": 20,
                "maxChars": 100,
            },
        ),
        ("read_reviewed_work", {**TASK, "sourceId": "evidence.geology"}),
        ("draft_report", {**TASK, **WRITTEN, "revision": "r3"}),
        ("get_review_status", {"reviewId": "review.report"}),
        ("get_review_status", {}),
        (
            "release_report",
            {"reviewId": "review.report", "packetDigest": "b" * 64, "grantId": "grant.report"},
        ),
    ]


@pytest.mark.asyncio
async def test_a_report_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    """Otherwise a model could believe that its own value or its approval had been taken over."""
    tools = reporter_mcp.ReporterTools(BACKEND)
    [highlight] = ITEM["highlights"]
    for wrong, place in (
        ({"summary": "No highlights"}, "highlights"),
        ({**ITEM, "highlights": ["finding.net-pay"]}, "highlights"),
        ({**ITEM, "highlights": [{**highlight, "value": 14}]}, "Extra inputs are not permitted"),
        ({**ITEM, "disclosures": []}, "Extra inputs are not permitted"),
        ({**ITEM, "approved": True}, "Extra inputs are not permitted"),
    ):
        for tool in (tools.draft_report, tools.prepare_report_review):
            refused = await tool("task.report", "r1", wrong)
            answer = refused["structuredContent"]
            assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
            assert place in answer["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_a_finding_is_no_source_and_the_answer_says_so(monkeypatch):
    async def client(config, name, arguments, **kwargs):
        blocker = {"success": False, "blocker": {"code": "source_not_supplied"}, "error": "blocked"}
        return {"isError": True, "structuredContent": blocker}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = reporter_mcp.ReporterTools(BACKEND)
    refused = await tools.read_report_source("finding.net-pay", "r1")
    assert "read it with read_reviewed_work" in json.dumps(refused)


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["unknown_highlight", "source_not_supplied", "unsupported_number"])
async def test_a_refused_report_can_be_corrected_without_the_person(monkeypatch, code):
    """In 12 of 15 rehearsed submissions a model stopped after such a refusal, although the message had the right IDs."""

    async def client(config, name, arguments, **kwargs):
        return {"isError": True, "structuredContent": {"success": False, "blocker": {"code": code}, "error": "blocked"}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = reporter_mcp.ReporterTools(BACKEND)
    for tool in (tools.draft_report, tools.prepare_report_review):
        told = (await tool("task.report", "r1", ITEM))["structuredContent"]["whatNow"]
        assert "Nothing was submitted" in told and "call this tool again" in told and "Ask nobody" in told


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "product.report", "revision": "r2"}}
    draft = {"work": work, "publication": {"publicationAllowed": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "reporter"}}
    receipt = {"reviewId": "review.report", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_report" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = reporter_mcp.ReporterTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_report_review("task.report", "r1", ITEM, "r2", "a" * 64)
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, **WRITTEN, "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert (candidate["work"], candidate["publication"]) == (work, draft["publication"])
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.reporter"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_an_approved_report_is_released_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.report",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.report",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.report"))["state"] == "completed"
    assert calls == ["get_review_status", "release_report"]


@pytest.mark.asyncio
async def test_no_submitted_report_does_not_mean_that_there_is_no_reviewed_work(monkeypatch):
    """Asked who approved the sources, a model read the state of its own report, and said that nothing was approved."""

    async def client(config, name, arguments, **kwargs):
        refused = {"success": False, "blocker": {"code": "review_unavailable"}}
        return {"isError": True, "structuredContent": refused, "content": []}

    monkeypatch.setattr(role_tools, "call_tool", client)
    answer = (await reporter_mcp.ReporterTools(BACKEND).report_review_status())["structuredContent"]
    assert "your own report only" in answer["whatNow"] and "read_report_inputs" in answer["whatNow"]
