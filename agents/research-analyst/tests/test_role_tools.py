import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import research_mcp

QUOTE = {
    "document_id": "document.one",
    "document_revision": "r2",
    "section_id": "part",
    "quote": "Café 🛢",
}
ITEM = {"question_id": "question.one", **QUOTE, "quote": "12 active rigs", "occurrence": 1}
PLACE = {"documentRef": {"id": "document.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {"questionId": "question.one", **PLACE, "quote": "12 active rigs", "occurrence": 1}
TASK = {"taskRef": {"id": "task.research", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"publicationAllowed": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_and_review_references(calls):
    tools = research_mcp.ResearchAnalystTools(BACKEND)
    result = await tools.read_research_inputs("task.research", "r1")
    assert result["structuredContent"]["analysis"]["publicationAllowed"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_research_source("source.corpus", "r2", 20, 100)
    await tools.read_research_evidence("task.research", "r1", "document.one", "r2", "part", 0, 6)
    await tools.check_research_coverage("task.research", "r1")
    await tools.draft_research_packet(
        "task.research", "r1", {"summary": "Proposed packet", "findings": [ITEM]}, "r3"
    )
    await tools.research_review_status("review.research")
    await tools.research_review_status()
    await tools.record_research_packet("review.research", "b" * 64, "grant.research")
    assert [name for name, _ in calls] == [
        "read_research_inputs",
        "read_research_source",
        "read_research_evidence",
        "check_research_coverage",
        "draft_research_packet",
        "get_review_status",
        "get_review_status",
        "record_research_packet",
    ]
    assert calls[1][1] == {
        "sourceRef": {"id": "source.corpus", "revision": "r2"},
        "offset": 20,
        "maxChars": 100,
    }
    assert calls[2][1] == {**TASK, **PLACE, "offset": 0, "maxChars": 6}
    assert calls[-4][1] == {
        **TASK,
        "summary": "Proposed packet",
        "findings": [WRITTEN],
        "revision": "r3",
    }
    assert calls[-1][1] == {
        "reviewId": "review.research",
        "packetDigest": "b" * 64,
        "grantId": "grant.research",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = research_mcp.ResearchAnalystTools(BACKEND)
    wrong = {
        "question_id": "question.one",
        "quote": "12 active rigs",
        "statement": "Activity is up",
    }
    for tool in (tools.draft_research_packet, tools.prepare_research_review):
        refused = await tool(
            "task.research", "r1", {"summary": "Proposed", "findings": [ITEM, wrong]}
        )
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "findings.1.statement" in answer["error"]
            and "findings.1.document_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_research_does_not_know_is_refused_and_not_dropped_without_a_word(
    calls,
):
    """Otherwise a model could believe that its approval or its value had been taken over."""
    tools = research_mcp.ResearchAnalystTools(BACKEND)
    packet = {"summary": "Proposed", "findings": [ITEM]}
    for forged in (
        {**packet, "publicationAllowed": True},
        {**packet, "findings": [{**ITEM, "cost": "1.00"}]},
        {**packet, "findings": [{**ITEM, "sha256": "0"}]},
    ):
        refused = await tools.prepare_research_review("task.research", "r1", forged)
        assert (
            refused["isError"]
            and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.research", "revision": "r2"}}
    draft = {"work": work, "research": {"publicationAllowed": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.research"}}
    receipt = {"reviewId": "review.research", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_research_packet" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = research_mcp.ResearchAnalystTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_research_review(
        "task.research", "r1", {"summary": "Proposed", "findings": [ITEM]}, "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {
        **TASK,
        "summary": "Proposed",
        "findings": [WRITTEN],
        "revision": "r2",
    }
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["research"] == draft["research"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.research-analyst"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "research": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = research_mcp.ResearchAnalystTools(BACKEND)
    refused = await tools.prepare_research_review(
        "task.research", "r1", {"summary": "Proposed", "findings": [ITEM]}
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_research_packet"]


@pytest.mark.asyncio
async def test_an_approved_packet_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.research",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.research",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.research"))["state"] == "completed"
    assert calls == ["get_review_status", "record_research_packet"]


@pytest.mark.asyncio
async def test_an_interpretation_is_sent_only_with_the_documents_that_it_rests_on(calls):
    tools = research_mcp.ResearchAnalystTools(BACKEND)
    packet = {"summary": "Proposed", "findings": [ITEM]}
    reading = {"text": "Activity is flat.", "document_ids": ["document.one"]}
    await tools.draft_research_packet("task.research", "r1", {**packet, "interpretation": reading})
    [(_, sent)] = calls
    assert sent["interpretation"] == {"text": "Activity is flat.", "documentIds": ["document.one"]}
    claimed = {**reading, "status": "verified"}
    refused = await tools.draft_research_packet(
        "task.research", "r1", {**packet, "interpretation": claimed}
    )
    assert "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert len(calls) == 1
