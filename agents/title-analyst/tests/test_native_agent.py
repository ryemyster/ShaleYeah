from pathlib import Path

import pytest
from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_title_agent_owns_citation_and_memo_tools_and_requires_confirmation_for_recording():
    from app.agent import create_title_analyst_agent

    agent = create_title_analyst_agent()
    assert agent.name == "title_analyst"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    names.discard("")  # the skills
    assert names == {
        "read_title_inputs",
        "read_title_source",
        "read_title_instrument",
        "examine_ownership",
        "trace_chain_of_title",
        "check_burdens",
        "analyze_lease",
        "draft_title_packet",
        "prepare_title_review",
        "title_review_status",
        "record_title_packet",
    }
    write = next(tool for tool in agent.tools if getattr(tool, "name", "") == "record_title_packet")
    assert write._require_confirmation is True
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction
    assert "only the enrolled title reviewer can" in agent.instruction


def test_the_employee_has_no_tool_that_reaches_its_own_policy():
    from app.agent import create_title_analyst_agent

    names = {
        getattr(tool, "name", "") or getattr(tool, "__name__", "")
        for tool in create_title_analyst_agent().tools
    }
    assert not [
        name for name in names if any(word in name for word in ("policy", "autonomy", "decide"))
    ]


@pytest.mark.asyncio
async def test_every_tool_uses_the_external_connection_that_the_operator_selected(monkeypatch):
    from app import title_mcp
    from app.agent import create_title_analyst_agent

    async def credential():
        raise AssertionError("Building the agent must not resolve credentials")

    selected = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)
    used = []

    async def answer(config, name, _arguments, **_options):
        used.append((config.endpoint, name))
        return {"structuredContent": {"success": True, "analysis": {}}}

    monkeypatch.setattr(title_mcp, "call_tool", answer)
    tools = create_title_analyst_agent(backend_config=selected).tools
    read = next(tool for tool in tools if getattr(tool, "__name__", "") == "read_title_inputs")
    await read("task.title", "r1")
    assert used == [("https://operator.example/mcp", "read_title_inputs")]


def test_agent_module_is_owned_by_title_analyst():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
