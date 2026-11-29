import copy
import json

import pytest
from shaleyeah_mcp import MCPClientConfig, MCPClientError


async def no_credential():
    raise AssertionError("Mapping tests must not resolve credentials")


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_provision_and_review_bindings(monkeypatch):
    from app import development_mcp as role

    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        return {
            "isError": False,
            "structuredContent": {"success": True, "analysis": {"operationalApproval": False}},
            "content": [{"type": "text", "text": "duplicate encoding"}],
        }

    monkeypatch.setattr(role, "call_tool", client)
    tools = role.DevelopmentPlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential)
    )
    await tools.read_development_inputs("task.development", "r1")
    await tools.read_development_source("source.corpus", "r2", 20, 100)
    await tools.read_development_evidence(
        "task.development", "r1", "evidence.contract", "r2", "transfer", 0, 6
    )
    result = await tools.cite_development_evidence(
        "task.development", "r1", "evidence.contract", "r2", "transfer", "Café 🛢 LLC"
    )
    assert "content" not in result
    await tools.get_context_source_metadata("source.corpus", "r2", "export")
    selected = [
        {"evidenceRef": {"id": "evidence.contract", "revision": "r2"}, "sectionId": "transfer"}
    ]
    await tools.create_development_plan("task.development", "r1")
    await tools.estimate_project_timeline("task.development", "r1")
    await tools.monitor_development_progress("task.development", "r1")
    proposal = {"version": "0.1.0", "summary": "Proposed memo", "observations": []}
    await tools.draft_development_packet("task.development", "r1", json.dumps(proposal), "r3")
    await tools.prepare_development_review('{"work":{}}')
    await tools.development_review_status("review.development")
    await tools.record_development_packet("review.development", "a" * 64, "grant.development")
    assert [name for name, _ in calls] == [
        "read_development_inputs",
        "read_development_source",
        "read_development_evidence",
        "cite_development_evidence",
        "get_context_source_metadata",
        "create_development_plan",
        "estimate_project_timeline",
        "monitor_development_progress",
        "draft_development_packet",
        "prepare_development_review",
        "development_review_status",
        "record_development_packet",
    ]
    assert calls[2][1] == {
        "taskRef": {"id": "task.development", "revision": "r1"},
        **selected[0],
        "offset": 0,
        "maxChars": 6,
    }
    assert calls[3][1] == {
        "taskRef": {"id": "task.development", "revision": "r1"},
        **selected[0],
        "quote": "Café 🛢 LLC",
    }
    assert calls[8][1] == {
        "taskRef": {"id": "task.development", "revision": "r1"},
        "proposal": proposal,
        "revision": "r3",
    }
    assert "riskProfile" not in json.dumps(calls)


@pytest.mark.asyncio
async def test_current_cited_work_is_verified_before_host_context_is_retained(monkeypatch):
    from app import development_mcp as role

    work = {
        "scope": {"taskId": "task.development"},
        "taskRevision": "r1",
        "artifact": {"revision": "r1"},
        "findings": [{"value": 0}],
    }
    development = {
        "version": "0.1.0",
        "summary": "Proposed memo",
        "observations": [],
        "operationalApproval": False,
    }
    retained, calls = [], []

    class Hooks:
        async def review_context(self, actual):
            retained.append(actual)
            return {"host": "context"}

        async def record_review(self, receipt):
            retained.append(receipt)

    async def client(config, name, args, **kwargs):
        calls.append((name, args))
        if name == "draft_development_packet":
            return {
                "structuredContent": {
                    "success": True,
                    "analysis": {"work": work, "development": development},
                }
            }
        assert name == "prepare_development_review" and args["candidate"]["context"] == {
            "host": "context"
        }
        return {"structuredContent": {"success": True, "analysis": {"state": "awaiting-review"}}}

    monkeypatch.setattr(role, "call_tool", client)
    tools = role.DevelopmentPlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential),
        context_hooks=Hooks(),
    )
    candidate = {"work": work, "development": development, "evaluations": []}
    for mutate in [
        lambda value: value["work"]["findings"][0].update(value=False),
        lambda value: value["development"].update(operationalApproval=True),
    ]:
        forged = copy.deepcopy(candidate)
        mutate(forged)
        with pytest.raises(MCPClientError) as caught:
            await tools.prepare_development_review(json.dumps(forged))
        assert caught.value.code == "source_fidelity_mismatch"
        assert not retained
    await tools.prepare_development_review(json.dumps(candidate))
    assert retained == [work, {"state": "awaiting-review"}]
    assert calls[-2][1]["proposal"] == {
        key: development[key] for key in ("version", "summary", "observations")
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ['{"work":{},"work":{}}', '{"work":NaN}', "[]", '{"work":1e309}'])
async def test_invalid_review_json_never_dispatches(monkeypatch, text):
    from app import development_mcp as role

    async def forbidden(*args, **kwargs):
        raise AssertionError("Invalid JSON must not dispatch")

    monkeypatch.setattr(role, "call_tool", forbidden)
    tools = role.DevelopmentPlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential)
    )
    with pytest.raises(MCPClientError):
        await tools.prepare_development_review(text)


@pytest.mark.asyncio
async def test_shared_review_supervisor_translates_only_fixed_development_operations():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        value = (
            {
                "reviewId": "review.development",
                "state": "approved",
                "packetDigest": "a" * 64,
                "grantId": "grant.development",
            }
            if name == "development_review_status"
            else {"stored": True}
        )
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential),
        client=client,
    )
    assert (await supervisor.resume("review.development"))["state"] == "completed"
    assert calls == ["development_review_status", "record_development_packet"]
