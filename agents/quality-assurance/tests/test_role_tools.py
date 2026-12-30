import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import qa_mcp

ITEM = {
    "action": "request_repair",
    "reason": "rule.units failed",
    "repair_owner": "data-owner",
}
WRITTEN = {"action": "request_repair", "reason": "rule.units failed", "repairOwner": "data-owner"}
TASK = {"taskRef": {"id": "task.qa", "revision": "r1"}}
RESULT = {"resultRef": {"id": "result.qa.1", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"summary": {"status": "FAIL"}}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_result_and_review_references(calls):
    tools = qa_mcp.QualityAssuranceTools(BACKEND)
    result = await tools.run_quality_tests("task.qa", "r1")
    assert result["structuredContent"]["analysis"]["summary"]["status"] == "FAIL"
    assert "content" not in result, "the same result a second time, as text"
    await tools.read_quality_inputs("task.qa", "r1")
    await tools.read_quality_source("source.wells", "r2", 20, 100)
    await tools.read_quality_report("task.qa", "r1")
    await tools.read_quality_report("task.qa", "r1", "result.qa.1")
    await tools.draft_disposition("task.qa", "r1", ITEM, "r3")
    await tools.disposition_review_status("review.qa")
    await tools.disposition_review_status()
    await tools.record_disposition("review.qa", "b" * 64, "grant.qa")
    assert calls == [
        ("run_quality_tests", TASK),
        ("read_quality_inputs", TASK),
        (
            "read_quality_source",
            {"sourceRef": {"id": "source.wells", "revision": "r2"}, "offset": 20, "maxChars": 100},
        ),
        ("generate_quality_report", TASK),
        ("generate_quality_report", {**TASK, **RESULT}),
        ("draft_disposition", {**TASK, **WRITTEN, "revision": "r3"}),
        ("get_review_status", {"reviewId": "review.qa"}),
        ("get_review_status", {}),
        (
            "record_disposition",
            {"reviewId": "review.qa", "packetDigest": "b" * 64, "grantId": "grant.qa"},
        ),
    ]


@pytest.mark.asyncio
async def test_a_missing_result_says_that_the_employee_can_run_the_rules_itself(monkeypatch):
    """A model asked the person for a permission that nobody needs, and answered that the data was not checked."""

    async def client(config, name, arguments, **kwargs):
        refused = {"success": False, "blocker": {"code": "no_result"}}
        return {"isError": True, "structuredContent": refused, "content": []}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = qa_mcp.QualityAssuranceTools(BACKEND)
    for answer in (
        await tools.draft_disposition("task.qa", "r1", ITEM),
        await tools.prepare_disposition_review("task.qa", "r1", ITEM),
    ):
        explained = answer["structuredContent"]["whatNow"]
        assert "run_quality_tests" in explained and "permission" in explained


@pytest.mark.asyncio
async def test_a_result_and_an_end_are_sent_only_if_they_were_written(calls):
    tools = qa_mcp.QualityAssuranceTools(BACKEND)
    until = "2026-12-28T12:30:00Z"
    written = {**ITEM, "result_id": "result.qa.1", "expires_at": until}
    await tools.draft_disposition("task.qa", "r1", written)
    [(_, sent)] = calls
    assert sent == {**TASK, **WRITTEN, **RESULT, "expiresAt": until, "revision": "r1"}


@pytest.mark.asyncio
async def test_a_disposition_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    """Otherwise a model could believe that its approval or its waiver had been taken over."""
    tools = qa_mcp.QualityAssuranceTools(BACKEND)
    for wrong, place in (
        ({"action": "request_repair", "reason": "It failed"}, "repair_owner"),
        ({**ITEM, "action": "waive"}, "action"),
        ({**ITEM, "approved": True}, "Extra inputs are not permitted"),
        ({**ITEM, "status": "PASS"}, "Extra inputs are not permitted"),
    ):
        for tool in (tools.draft_disposition, tools.prepare_disposition_review):
            refused = await tool("task.qa", "r1", wrong)
            answer = refused["structuredContent"]
            assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
            assert place in answer["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "product.quality", "revision": "r2"}}
    draft = {"work": work, "disposition": {"approvalAllowed": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "quality-assurance"}}
    receipt = {"reviewId": "review.qa", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_disposition" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = qa_mcp.QualityAssuranceTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_disposition_review("task.qa", "r1", ITEM, "r2", "a" * 64)
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, **WRITTEN, "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert (candidate["work"], candidate["disposition"]) == (work, draft["disposition"])
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.quality-assurance"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_an_approved_disposition_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.qa",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.qa",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.qa"))["state"] == "completed"
    assert calls == ["get_review_status", "record_disposition"]
