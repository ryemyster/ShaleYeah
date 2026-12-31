import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


@pytest.mark.asyncio
async def test_native_tool_results_do_not_repeat_complete_structured_packets_as_text(monkeypatch):
    from app import risk_analysis_mcp

    payload = {
        "success": True,
        "analysis": {"riskAccepted": False, "reviewStatus": "unreviewed"},
    }
    result = {
        "isError": False,
        "structuredContent": payload,
        "content": [{"type": "text", "text": json.dumps(payload)}],
    }

    async def client(*args, **kwargs):
        return result

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = risk_analysis_mcp.RiskAnalystTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)
    )
    actual = await tools.read_risk_inputs("task.risk", "r1")
    assert actual["structuredContent"] == payload
    assert "content" not in actual
    assert "content" in result, "The adapter must not mutate the client receipt"
    result.update(isError=True, structuredContent={"success": False})
    assert (await tools.read_risk_inputs("task.risk", "r1"))["content"] == result["content"]


@pytest.mark.asyncio
async def test_role_tools_preserve_task_model_and_exact_review_references(monkeypatch):
    from app import risk_analysis_mcp

    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append((config.endpoint, name, arguments))
        return {
            "isError": False,
            "structuredContent": {"success": True, "analysis": {"riskAccepted": False}},
        }

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = risk_analysis_mcp.RiskAnalystTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)
    )
    await tools.read_risk_inputs("task.risk", "r1")
    await tools.read_risk_source("source.register", "r2", 10, 200)
    result = await tools.compare_risk_scenarios("task.risk", "r1", ["joint.base", "joint.low"])
    assert result["structuredContent"]["analysis"]["riskAccepted"] is False
    await tools.compare_risk_scenarios("task.risk", "r1")
    await tools.draft_risk("task.risk", "r1", "joint.base", "r3")
    await tools.risk_review_status("review.risk")
    await tools.risk_review_status()
    await tools.record_risk_assessment("review.risk", "b" * 64, "grant.risk")
    assert [name for _, name, _ in calls] == [
        "read_risk_inputs",
        "read_risk_source",
        "compare_risk_scenarios",
        "compare_risk_scenarios",
        "draft_risk",
        "get_review_status",
        "get_review_status",
        "record_risk_assessment",
    ]
    assert calls[1][2] == {
        "sourceRef": {"id": "source.register", "revision": "r2"},
        "offset": 10,
        "maxChars": 200,
    }
    assert calls[2][2]["modelIds"] == ["joint.base", "joint.low"]
    assert calls[3][2] == {"taskRef": {"id": "task.risk", "revision": "r1"}}, "without names, the server takes all"
    assert calls[4][2] == {
        "taskRef": {"id": "task.risk", "revision": "r1"},
        "modelId": "joint.base",
        "revision": "r3",
    }
    assert calls[-1][2] == {
        "reviewId": "review.risk",
        "packetDigest": "b" * 64,
        "grantId": "grant.risk",
    }


@pytest.mark.asyncio
async def test_the_model_names_the_work_and_the_servers_own_draft_is_submitted(monkeypatch):
    from app import risk_analysis_mcp

    work = {"artifact": {"id": "work.risk", "revision": "r2"}}
    draft = {"work": work, "risk": {"riskAccepted": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.risk"}}
    receipt = {"reviewId": "review.risk", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_risk" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = risk_analysis_mcp.RiskAnalystTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential),
        context_hooks=Hooks(),
    )
    await tools.prepare_risk_review("task.risk", "r1", "joint.base", "r2", "a" * 64)
    (_, drafted), (_, submitted) = calls
    assert drafted == {
        "taskRef": {"id": "task.risk", "revision": "r1"},
        "modelId": "joint.base",
        "revision": "r2",
    }
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert set(candidate) == {"work", "risk", "context", "evaluations"}
    assert (candidate["work"], candidate["context"]) == (work, manifest)
    assert [item["result"] for item in candidate["evaluations"]] == ["pending"]
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_supervisor_executes_only_the_bound_approved_private_appraisal():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, arguments):
        calls.append((name, arguments))
        analysis = (
            {
                "reviewId": "review.risk",
                "state": "approved",
                "packetDigest": "a" * 64,
                "grantId": "grant.risk",
            }
            if name == "get_review_status"
            else {"stored": True}
        )
        return {"structuredContent": {"success": True, "analysis": analysis}}

    supervisor = ReviewSupervisor(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential),
        client=client,
    )
    assert (await supervisor.resume("review.risk"))["state"] == "completed"
    assert calls[-1] == (
        "record_risk_assessment",
        {"reviewId": "review.risk", "packetDigest": "a" * 64, "grantId": "grant.risk"},
    )
