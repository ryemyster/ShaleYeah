"""What the employee sends to Market, and what it cannot send."""

import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig, MCPClientError

from app import market_mcp

TASK = {"taskRef": {"id": "task.market", "revision": "r1"}}
WORDS = {
    "title": "Appalachia gas",
    "summary": "The operator was paid less than the benchmark.",
    "limitations": ["Two days only"],
}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"commercialAuthority": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_source_and_review_references(calls):
    tools = market_mcp.MarketAnalystTools(BACKEND)
    result = await tools.read_market_inputs("task.market", "r1")
    assert result["structuredContent"]["analysis"]["commercialAuthority"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_market_source("evidence.series", "s1", 2, 80)
    await tools.calculate_market_scenarios("task.market", "r1")
    await tools.draft_market_scenario("task.market", "r1", WORDS, "r3")
    await tools.market_review_status("review.market")
    await tools.market_review_status()
    await tools.record_market_scenarios("review.market", "b" * 64, "grant.market")
    assert calls == [
        ("read_market_inputs", TASK),
        (
            "read_market_source",
            {
                "sourceRef": {"id": "evidence.series", "revision": "s1"},
                "offset": 2,
                "maxChars": 80,
            },
        ),
        ("calculate_market_scenarios", TASK),
        ("draft_market_scenario", {**TASK, **WORDS, "revision": "r3"}),
        ("get_review_status", {"reviewId": "review.market"}),
        ("get_review_status", {}),
        (
            "record_market_scenarios",
            {"reviewId": "review.market", "packetDigest": "b" * 64, "grantId": "grant.market"},
        ),
    ]


@pytest.mark.asyncio
async def test_words_that_do_not_fit_are_explained_before_the_server_is_asked(calls):
    tools = market_mcp.MarketAnalystTools(BACKEND)
    for tool in (tools.draft_market_scenario, tools.prepare_market_review):
        refused = await tool("task.market", "r1", {"title": 7, "limitations": []})
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert "title" in answer["error"] and "summary" in answer["error"]
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "extra",
    [{"price": 3.8}, {"scenarioIds": ["base"]}, {"commercialAuthority": True}],
    ids=["price", "chosen-scenarios", "authority"],
)
async def test_a_field_that_market_does_not_take_is_refused_and_not_dropped_without_a_word(
    calls, extra
):
    """Otherwise a model could believe that its price or its approval had been taken over."""
    tools = market_mcp.MarketAnalystTools(BACKEND)
    refused = await tools.prepare_market_review("task.market", "r1", {**WORDS, **extra})
    assert refused["isError"]
    assert "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.market", "revision": "r2"}}
    draft = {"work": work, "market": {"commercialAuthority": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.market-analyst"}}
    receipt = {"reviewId": "review.market", "state": "awaiting-review"}
    recorded, made = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        analysis = draft if name == "draft_market_scenario" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = market_mcp.MarketAnalystTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_market_review("task.market", "r1", WORDS, "r2", "a" * 64)
    (_, drafted), (submitting, submitted) = made
    assert drafted == {**TASK, **WORDS, "revision": "r2"}
    assert submitting == "prepare_review" and submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["market"] == draft["market"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.market-analyst"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "market": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = market_mcp.MarketAnalystTools(BACKEND)
    refused = await tools.prepare_market_review("task.market", "r1", WORDS)
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert made == ["draft_market_scenario"]


@pytest.mark.asyncio
async def test_a_refusal_of_the_server_stays_a_refusal(monkeypatch):
    failed = {"isError": True, "structuredContent": {"success": False, "code": "source_use_denied"}}

    async def client(*args, **kwargs):
        return failed

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = market_mcp.MarketAnalystTools(BACKEND)
    assert await tools.read_market_inputs("task.market", "r1") == failed


@pytest.mark.asyncio
async def test_only_an_approved_packet_is_recorded_and_only_once():
    from app.review_supervision import ReviewSupervisor

    made = []
    state = {"reviewId": "review.market", "state": "awaiting-review", "packetDigest": "a" * 64}

    async def client(config, name, arguments):
        made.append((name, arguments))
        result = {"stored": True} if name == "record_market_scenarios" else dict(state)
        return {"structuredContent": {"success": True, "analysis": result}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.market"))["state"] == "awaiting-review"
    assert [name for name, _ in made] == ["get_review_status"]
    state.update(state="approved", grantId="grant.human")
    completed = await supervisor.resume("review.market")
    assert completed["state"] == "completed" and completed["outcome"]["stored"] is True
    assert made[-1] == (
        "record_market_scenarios",
        {"reviewId": "review.market", "packetDigest": "a" * 64, "grantId": "grant.human"},
    )


@pytest.mark.asyncio
async def test_the_supervisor_does_not_turn_a_denial_into_success():
    from app.review_supervision import ReviewSupervisor

    async def denied(*args):
        return {"isError": True, "structuredContent": {"success": False}}

    with pytest.raises(MCPClientError) as error:
        await ReviewSupervisor(BACKEND, client=denied).resume("review.market")
    assert error.value.code == "review_blocked"
