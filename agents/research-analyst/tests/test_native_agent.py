from pathlib import Path

from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_research_agent_owns_citation_and_memo_tools_and_requires_confirmation_for_recording():
    from app.agent import create_research_analyst_agent

    agent = create_research_analyst_agent()
    assert agent.name == "research_analyst"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    assert names == {
        "research_analyst_backend_status",
        "read_research_inputs",
        "read_research_source",
        "read_research_evidence",
        "cite_research_evidence",
        "get_context_source_metadata",
        "conduct_market_research",
        "analyze_competition",
        "draft_research_packet",
        "prepare_research_review",
        "research_review_status",
        "record_research_packet",
    }
    write = next(
        tool for tool in agent.tools if getattr(tool, "name", "") == "record_research_packet"
    )
    assert write._require_confirmation is True
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction
    assert "qualified human" in agent.instruction


def test_discovery_uses_operator_selected_backend_without_resolving_credentials():
    from app.agent import create_research_analyst_agent

    async def credential():
        raise AssertionError("Discovery must not resolve credentials")

    agent = create_research_analyst_agent(
        backend_config=MCPClientConfig(
            endpoint="https://operator.example/mcp", credential=credential
        )
    )
    status = next(
        tool
        for tool in agent.tools
        if getattr(tool, "__name__", "") == "research_analyst_backend_status"
    )()
    assert status["url"] == "https://operator.example/mcp"
    assert status["independentBackend"] is True
    assert status["reviewBoundary"]["packet"] == "exact-enrolled-human-review-required"
    for key in (
        "investmentApproval",
        "publication",
        "professionalAcceptance",
        "sharedMemoryPromotion",
    ):
        assert status["reviewBoundary"][key] == "unsupported"


def test_agent_module_is_owned_by_research_analyst():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
