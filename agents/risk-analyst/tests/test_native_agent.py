from pathlib import Path

import pytest
from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_risk_analyst_owns_its_tools_and_exact_risk_review_boundary():
    from app.agent import create_risk_analyst_agent

    agent = create_risk_analyst_agent()
    assert agent.name == "risk_analyst"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    assert names >= {
        "calculate_risk",
        "compare_risk_scenarios",
        "draft_risk",
        "prepare_risk_review",
        "risk_review_status",
        "record_risk_assessment",
    }
    save = next(
        tool for tool in agent.tools if getattr(tool, "name", "") == "record_risk_assessment"
    )
    assert save._require_confirmation is True
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction


def test_the_employee_has_no_tool_that_reaches_its_own_policy():
    from app.agent import create_risk_analyst_agent

    names = {
        getattr(tool, "name", "") or getattr(tool, "__name__", "")
        for tool in create_risk_analyst_agent().tools
    }
    assert not [
        name for name in names if any(word in name for word in ("policy", "autonomy", "decide"))
    ]


@pytest.mark.asyncio
async def test_every_tool_uses_the_external_connection_that_the_operator_selected(monkeypatch):
    from app import risk_analysis_mcp
    from app.agent import create_risk_analyst_agent

    async def credential():
        raise AssertionError("Building the agent must not resolve credentials")

    selected = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)
    used = []

    async def answer(config, name, _arguments, **_options):
        used.append((config.endpoint, name))
        return {"structuredContent": {"success": True, "analysis": {}}}

    monkeypatch.setattr(risk_analysis_mcp, "call_tool", answer)
    tools = create_risk_analyst_agent(backend_config=selected).tools
    read = next(tool for tool in tools if getattr(tool, "__name__", "") == "read_risk_inputs")
    await read("task.risk", "r1")
    assert used == [("https://operator.example/mcp", "read_risk_inputs")]


def test_agent_module_is_owned_by_risk_analyst_instead_of_another_employee():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
