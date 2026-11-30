import copy
import json

import pytest
from shaleyeah_mcp import MCPClientConfig, MCPClientError


async def no_credential():
    raise AssertionError("Mapping tests must not resolve credentials")


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_provision_and_review_bindings(monkeypatch):
    from app import infrastructure_mcp as role

    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        return {
            "isError": False,
            "structuredContent": {"success": True, "analysis": {"operationalApproval": False}},
            "content": [{"type": "text", "text": "duplicate encoding"}],
        }

    monkeypatch.setattr(role, "call_tool", client)
    tools = role.InfrastructurePlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential)
    )
    await tools.read_infrastructure_inputs("task.infrastructure", "r1")
    await tools.read_infrastructure_source("source.corpus", "r2", 20, 100)
    await tools.read_infrastructure_evidence(
        "task.infrastructure", "r1", "evidence.contract", "r2", "transfer", 0, 6
    )
    result = await tools.cite_infrastructure_evidence(
        "task.infrastructure", "r1", "evidence.contract", "r2", "transfer", "Café 🛢 LLC"
    )
    assert "content" not in result
    await tools.get_context_source_metadata("source.corpus", "r2", "export")
    selected = [
        {"evidenceRef": {"id": "evidence.contract", "revision": "r2"}, "sectionId": "transfer"}
    ]
    await tools.plan_pipeline("task.infrastructure", "r1")
    await tools.size_facilities("task.infrastructure", "r1")
    await tools.estimate_costs("task.infrastructure", "r1")
    await tools.assess_compliance("task.infrastructure", "r1")
    proposal = {"version": "0.1.0", "summary": "Proposed memo", "observations": []}
    await tools.draft_infrastructure_packet("task.infrastructure", "r1", json.dumps(proposal), "r3")
    await tools.prepare_infrastructure_review('{"work":{}}')
    await tools.infrastructure_review_status("review.infrastructure")
    await tools.record_infrastructure_packet("review.infrastructure", "a" * 64, "grant.infrastructure")
    assert [name for name, _ in calls] == [
        "read_infrastructure_inputs",
        "read_infrastructure_source",
        "read_infrastructure_evidence",
        "cite_infrastructure_evidence",
        "get_context_source_metadata",
        "plan_pipeline",
        "size_facilities",
        "estimate_costs",
        "assess_compliance",
        "draft_infrastructure_packet",
        "prepare_infrastructure_review",
        "infrastructure_review_status",
        "record_infrastructure_packet",
    ]
    assert calls[2][1] == {
        "taskRef": {"id": "task.infrastructure", "revision": "r1"},
        **selected[0],
        "offset": 0,
        "maxChars": 6,
    }
    assert calls[3][1] == {
        "taskRef": {"id": "task.infrastructure", "revision": "r1"},
        **selected[0],
        "quote": "Café 🛢 LLC",
    }
    assert calls[9][1] == {
        "taskRef": {"id": "task.infrastructure", "revision": "r1"},
        "proposal": proposal,
        "revision": "r3",
    }
    assert "riskProfile" not in json.dumps(calls)


@pytest.mark.asyncio
async def test_current_cited_work_is_verified_before_host_context_is_retained(monkeypatch):
    from app import infrastructure_mcp as role

    work = {
        "scope": {"taskId": "task.infrastructure"},
        "taskRevision": "r1",
        "artifact": {"revision": "r1"},
        "findings": [{"value": 0}],
    }
    infrastructure = {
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
        if name == "draft_infrastructure_packet":
            return {
                "structuredContent": {
                    "success": True,
                    "analysis": {"work": work, "infrastructure": infrastructure},
                }
            }
        assert name == "prepare_infrastructure_review" and args["candidate"]["context"] == {
            "host": "context"
        }
        return {"structuredContent": {"success": True, "analysis": {"state": "awaiting-review"}}}

    monkeypatch.setattr(role, "call_tool", client)
    tools = role.InfrastructurePlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential),
        context_hooks=Hooks(),
    )
    candidate = {"work": work, "infrastructure": infrastructure, "evaluations": []}
    for mutate in [
        lambda value: value["work"]["findings"][0].update(value=False),
        lambda value: value["infrastructure"].update(operationalApproval=True),
    ]:
        forged = copy.deepcopy(candidate)
        mutate(forged)
        with pytest.raises(MCPClientError) as caught:
            await tools.prepare_infrastructure_review(json.dumps(forged))
        assert caught.value.code == "source_fidelity_mismatch"
        assert not retained
    await tools.prepare_infrastructure_review(json.dumps(candidate))
    assert retained == [work, {"state": "awaiting-review"}]
    assert calls[-2][1]["proposal"] == {
        key: infrastructure[key] for key in ("version", "summary", "observations")
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ['{"work":{},"work":{}}', '{"work":NaN}', "[]", '{"work":1e309}'])
async def test_invalid_review_json_never_dispatches(monkeypatch, text):
    from app import infrastructure_mcp as role

    async def forbidden(*args, **kwargs):
        raise AssertionError("Invalid JSON must not dispatch")

    monkeypatch.setattr(role, "call_tool", forbidden)
    tools = role.InfrastructurePlannerTools(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential)
    )
    with pytest.raises(MCPClientError):
        await tools.prepare_infrastructure_review(text)


@pytest.mark.asyncio
async def test_shared_review_supervisor_translates_only_fixed_infrastructure_operations():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        value = (
            {
                "reviewId": "review.infrastructure",
                "state": "approved",
                "packetDigest": "a" * 64,
                "grantId": "grant.infrastructure",
            }
            if name == "infrastructure_review_status"
            else {"stored": True}
        )
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(
        MCPClientConfig(endpoint="https://operator.example/mcp", credential=no_credential),
        client=client,
    )
    assert (await supervisor.resume("review.infrastructure"))["state"] == "completed"
    assert calls == ["infrastructure_review_status", "record_infrastructure_packet"]
