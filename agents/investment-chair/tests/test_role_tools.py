import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import decision_mcp

QUOTE = {
    "evidence_id": "document.one",
    "evidence_revision": "r2",
    "section_id": "part",
    "quote": "Café 🛢",
}
ITEM = {"question_id": "question.one", **QUOTE, "quote": "18 percent", "occurrence": 1}
PLACE = {"evidenceRef": {"id": "document.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {"questionId": "question.one", **PLACE, "quote": "18 percent", "occurrence": 1}
TASK = {"taskRef": {"id": "task.investment", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"capitalApproval": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_and_review_references(calls):
    tools = decision_mcp.InvestmentChairTools(BACKEND)
    result = await tools.read_investment_inputs("task.investment", "r1")
    assert result["structuredContent"]["analysis"]["capitalApproval"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_investment_source("source.corpus", "r2", 20, 100)
    await tools.read_investment_evidence(
        "task.investment", "r1", "document.one", "r2", "part", 0, 6
    )
    for view in (
        tools.make_investment_decision,
        tools.calculate_bid_strategy,
        tools.analyze_portfolio_fit,
    ):
        await view("task.investment", "r1")
    await tools.draft_investment_packet(
        "task.investment", "r1", {"summary": "Proposed packet", "observations": [ITEM]}, "r3"
    )
    await tools.investment_review_status("review.investment")
    await tools.investment_review_status()
    await tools.record_investment_packet("review.investment", "b" * 64, "grant.investment")
    assert [name for name, _ in calls] == [
        "read_investment_inputs",
        "read_investment_source",
        "read_investment_evidence",
        "make_investment_decision",
        "calculate_bid_strategy",
        "analyze_portfolio_fit",
        "draft_investment_packet",
        "get_review_status",
        "get_review_status",
        "record_investment_packet",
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
        "reviewId": "review.investment",
        "packetDigest": "b" * 64,
        "grantId": "grant.investment",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = decision_mcp.InvestmentChairTools(BACKEND)
    wrong = {"question_id": "question.one", "quote": "18 percent", "statement": "It is approved"}
    for tool in (tools.draft_investment_packet, tools.prepare_investment_review):
        refused = await tool(
            "task.investment", "r1", {"summary": "Proposed", "observations": [ITEM, wrong]}
        )
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "observations.1.statement" in answer["error"]
            and "observations.1.evidence_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_investment_does_not_know_is_refused_and_not_dropped_without_a_word(
    calls,
):
    """Otherwise a model could believe that its approval or its value had been taken over."""
    tools = decision_mcp.InvestmentChairTools(BACKEND)
    packet = {"summary": "Proposed", "observations": [ITEM]}
    for forged in (
        {**packet, "capitalApproval": True},
        {**packet, "observations": [{**ITEM, "cost": "1.00"}]},
        {**packet, "observations": [{**ITEM, "sha256": "0"}]},
    ):
        refused = await tools.prepare_investment_review("task.investment", "r1", forged)
        assert (
            refused["isError"]
            and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.investment", "revision": "r2"}}
    draft = {"work": work, "investment": {"capitalApproval": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.investment"}}
    receipt = {"reviewId": "review.investment", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_investment_packet" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = decision_mcp.InvestmentChairTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_investment_review(
        "task.investment", "r1", {"summary": "Proposed", "observations": [ITEM]}, "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, "summary": "Proposed", "observations": [WRITTEN], "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["investment"] == draft["investment"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.investment-chair"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "investment": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = decision_mcp.InvestmentChairTools(BACKEND)
    refused = await tools.prepare_investment_review(
        "task.investment", "r1", {"summary": "Proposed", "observations": [ITEM]}
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_investment_packet"]


@pytest.mark.asyncio
async def test_an_approved_packet_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.investment",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.investment",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.investment"))["state"] == "completed"
    assert calls == ["get_review_status", "record_investment_packet"]
