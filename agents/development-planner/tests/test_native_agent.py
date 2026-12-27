from pathlib import Path

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_development_agent_owns_reading_drafting_and_review_tools():
    from app.agent import create_development_planner_agent

    agent = create_development_planner_agent()
    assert agent.name == "development_planner"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    names.discard("")  # the skills
    assert names == {
        "read_development_inputs",
        "read_development_source",
        "read_development_evidence",
        "create_development_plan",
        "estimate_project_timeline",
        "monitor_development_progress",
        "draft_development_packet",
        "prepare_development_review",
        "development_review_status",
        "record_development_packet",
    }
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction
    assert "only the enrolled asset owner can" in agent.instruction


@pytest.mark.asyncio
async def test_only_the_owners_policy_lets_a_packet_be_saved_without_a_pause(monkeypatch):
    from app.agent import create_development_planner_agent

    receipt = {"state": "approved", "packetDigest": "a" * 64}

    async def answer(_config, name, arguments, **_options):
        assert (name, arguments) == ("get_review_status", {"reviewId": "review.1"})
        return {"structuredContent": {"success": True, "analysis": receipt}}

    monkeypatch.setattr(role_tools, "call_tool", answer)
    tools = create_development_planner_agent().tools
    save = next(tool for tool in tools if getattr(tool, "name", "") == "record_development_packet")
    exact = {"review_id": "review.1", "packet_digest": "a" * 64, "grant_id": "grant.1"}
    assert await save._require_confirmation(**exact) is True, "a person's approval still pauses"
    receipt["approver"] = "policy"
    assert await save._require_confirmation(**exact) is True, "off by default"
    monkeypatch.setenv("DEVELOPMENT_PLANNER_POLICY_SAVES", "enabled")
    assert await save._require_confirmation(**exact) is False


def test_the_employee_has_no_tool_that_reaches_its_own_policy():
    from app.agent import create_development_planner_agent

    names = {
        getattr(tool, "name", "") or getattr(tool, "__name__", "")
        for tool in create_development_planner_agent().tools
    }
    assert not [
        name for name in names if any(word in name for word in ("policy", "autonomy", "decide"))
    ]


@pytest.mark.asyncio
async def test_every_tool_uses_the_external_connection_that_the_operator_selected(monkeypatch):
    from app.agent import create_development_planner_agent

    async def credential():
        raise AssertionError("Building the agent must not resolve credentials")

    selected = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)
    used = []

    async def answer(config, name, _arguments, **_options):
        used.append((config.endpoint, name))
        return {"structuredContent": {"success": True, "analysis": {}}}

    monkeypatch.setattr(role_tools, "call_tool", answer)
    tools = create_development_planner_agent(backend_config=selected).tools
    read = next(
        tool for tool in tools if getattr(tool, "__name__", "") == "read_development_inputs"
    )
    await read("task.development", "r1")
    assert used == [("https://operator.example/mcp", "read_development_inputs")]


def test_agent_module_is_owned_by_development_planner():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
