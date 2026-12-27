import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import drilling_mcp

QUOTE = {
    "evidence_id": "document.one",
    "evidence_revision": "r2",
    "section_id": "part",
    "quote": "Café 🛢",
}
ITEM = {
    "question_id": "question.one",
    "kind": "question",
    "statement": "Which datum applies?",
    "quotes": [QUOTE, {**QUOTE, "quote": "10000 ft", "occurrence": 1}],
}
PLACE = {"evidenceRef": {"id": "document.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {
    "questionId": "question.one",
    "kind": "question",
    "statement": "Which datum applies?",
    "citations": [
        {**PLACE, "quote": "Café 🛢"},
        {**PLACE, "quote": "10000 ft", "occurrence": 1},
    ],
}
TASK = {"taskRef": {"id": "task.drilling", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"operationalApproval": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_and_review_references(calls):
    tools = drilling_mcp.DrillingEngineerTools(BACKEND)
    result = await tools.read_drilling_inputs("task.drilling", "r1")
    assert result["structuredContent"]["analysis"]["operationalApproval"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_drilling_source("source.corpus", "r2", 20, 100)
    await tools.read_drilling_evidence("task.drilling", "r1", "document.one", "r2", "part", 0, 6)
    for view in (
        tools.design_drilling_program,
        tools.estimate_well_costs,
        tools.assess_drilling_risks,
    ):
        await view("task.drilling", "r1")
    await tools.draft_drilling_packet(
        "task.drilling", "r1", {"summary": "Proposed packet", "observations": [ITEM]}, "r3"
    )
    await tools.drilling_review_status("review.drilling")
    await tools.drilling_review_status()
    await tools.record_drilling_packet("review.drilling", "b" * 64, "grant.drilling")
    assert [name for name, _ in calls] == [
        "read_drilling_inputs",
        "read_drilling_source",
        "read_drilling_evidence",
        "design_drilling_program",
        "estimate_well_costs",
        "assess_drilling_risks",
        "draft_drilling_packet",
        "get_review_status",
        "get_review_status",
        "record_drilling_packet",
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
        "observations": [WRITTEN],
        "revision": "r3",
    }
    assert calls[-1][1] == {
        "reviewId": "review.drilling",
        "packetDigest": "b" * 64,
        "grantId": "grant.drilling",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = drilling_mcp.DrillingEngineerTools(BACKEND)
    wrong = {**ITEM, "kind": "verdict", "quotes": [{"quote": "10000 ft"}]}
    for tool in (tools.draft_drilling_packet, tools.prepare_drilling_review):
        refused = await tool(
            "task.drilling", "r1", {"summary": "Proposed", "observations": [ITEM, wrong]}
        )
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "observations.1.kind" in answer["error"]
            and "observations.1.quotes.0.evidence_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_drilling_does_not_know_is_refused_and_not_dropped_without_a_word(calls):
    """Otherwise a model could believe that its approval or its value had been taken over."""
    tools = drilling_mcp.DrillingEngineerTools(BACKEND)
    packet = {"summary": "Proposed", "observations": [ITEM]}
    for forged in (
        {**packet, "operationalApproval": True},
        {**packet, "observations": [{**ITEM, "cost": "1.00"}]},
        {**packet, "observations": [{**ITEM, "quotes": [{**ITEM["quotes"][0], "sha256": "0"}]}]},
    ):
        refused = await tools.prepare_drilling_review("task.drilling", "r1", forged)
        assert (
            refused["isError"]
            and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.drilling", "revision": "r2"}}
    draft = {"work": work, "drilling": {"operationalApproval": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.drilling"}}
    receipt = {"reviewId": "review.drilling", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_drilling_packet" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = drilling_mcp.DrillingEngineerTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_drilling_review(
        "task.drilling", "r1", {"summary": "Proposed", "observations": [ITEM]}, "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, "summary": "Proposed", "observations": [WRITTEN], "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["drilling"] == draft["drilling"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.drilling-engineer"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "drilling": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = drilling_mcp.DrillingEngineerTools(BACKEND)
    refused = await tools.prepare_drilling_review(
        "task.drilling", "r1", {"summary": "Proposed", "observations": [ITEM]}
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_drilling_packet"]


@pytest.mark.asyncio
async def test_an_approved_packet_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.drilling",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.drilling",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.drilling"))["state"] == "completed"
    assert calls == ["get_review_status", "record_drilling_packet"]
