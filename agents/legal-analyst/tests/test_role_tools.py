import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import legal_mcp

QUOTE = {
    "document_id": "document.one",
    "document_revision": "r2",
    "section_id": "part",
    "quote": "Café 🛢 LLC",
}
ITEM = {
    "question_id": "question.one",
    "kind": "question",
    "statement": "Who signed for the seller?",
    "quotes": [QUOTE, {**QUOTE, "quote": "one half", "occurrence": 1}],
}
PLACE = {"documentRef": {"id": "document.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {
    "questionId": "question.one",
    "kind": "question",
    "statement": "Who signed for the seller?",
    "citations": [
        {**PLACE, "quote": "Café 🛢 LLC"},
        {**PLACE, "quote": "one half", "occurrence": 1},
    ],
}
TASK = {"taskRef": {"id": "task.legal", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"legalClearance": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_and_review_references(calls):
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    result = await tools.read_legal_inputs("task.legal", "r1")
    assert result["structuredContent"]["analysis"]["legalClearance"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_legal_source("source.corpus", "r2", 20, 100)
    await tools.read_legal_provision("task.legal", "r1", "document.one", "r2", "part", 0, 6)
    place = {"document_id": "document.one", "document_revision": "r2", "section_id": "part"}
    await tools.compare_legal_sources("task.legal", "r1", [place])
    await tools.draft_legal_memo(
        "task.legal", "r1", {"title": "Proposed memo", "issues": [ITEM]}, "r3"
    )
    await tools.legal_review_status("review.legal")
    await tools.legal_review_status()
    await tools.record_legal_memo("review.legal", "b" * 64, "grant.legal")
    assert [name for name, _ in calls] == [
        "read_legal_inputs",
        "read_legal_source",
        "read_legal_provision",
        "compare_legal_sources",
        "draft_legal_memo",
        "get_review_status",
        "get_review_status",
        "record_legal_memo",
    ]
    assert calls[1][1] == {
        "sourceRef": {"id": "source.corpus", "revision": "r2"},
        "offset": 20,
        "maxChars": 100,
    }
    assert calls[2][1] == {**TASK, **PLACE, "offset": 0, "maxChars": 6}
    assert calls[-4][1] == {
        **TASK,
        "title": "Proposed memo",
        "issues": [WRITTEN],
        "revision": "r3",
    }
    assert calls[-1][1] == {
        "reviewId": "review.legal",
        "packetDigest": "b" * 64,
        "grantId": "grant.legal",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    wrong = {**ITEM, "kind": "verdict", "quotes": [{"quote": "one half"}]}
    for tool in (tools.draft_legal_memo, tools.prepare_legal_review):
        refused = await tool("task.legal", "r1", {"title": "Proposed", "issues": [ITEM, wrong]})
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "issues.1.kind" in answer["error"]
            and "issues.1.quotes.0.document_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_legal_does_not_know_is_refused_and_not_dropped_without_a_word(calls):
    """Otherwise a model could believe that its approval or its reading of the law had been taken over."""
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    memo = {"title": "Proposed", "issues": [ITEM]}
    for forged in (
        {**memo, "legalClearance": True},
        {**memo, "issues": [{**ITEM, "applies": True}]},
        {**memo, "issues": [{**ITEM, "quotes": [{**ITEM["quotes"][0], "sha256": "0"}]}]},
    ):
        refused = await tools.prepare_legal_review("task.legal", "r1", forged)
        assert refused["isError"] and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.legal", "revision": "r2"}}
    draft = {"work": work, "legal": {"legalClearance": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.legal"}}
    receipt = {"reviewId": "review.legal", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_legal_memo" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = legal_mcp.LegalAnalystTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_legal_review(
        "task.legal", "r1", {"title": "Proposed", "issues": [ITEM]}, "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, "title": "Proposed", "issues": [WRITTEN], "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["legal"] == draft["legal"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.legal-analyst"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "legal": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    refused = await tools.prepare_legal_review(
        "task.legal", "r1", {"title": "Proposed", "issues": [ITEM]}
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_legal_memo"]


@pytest.mark.asyncio
async def test_an_approved_memo_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.legal",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.legal",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.legal"))["state"] == "completed"
    assert calls == ["get_review_status", "record_legal_memo"]
