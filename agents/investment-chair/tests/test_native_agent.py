from pathlib import Path

from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_investment_agent_owns_citation_and_memo_tools_and_requires_confirmation_for_recording():
    from app.agent import create_investment_chair_agent

    agent = create_investment_chair_agent()
    assert agent.name == "investment_chair"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    assert names == {
        "investment_chair_backend_status",
        "read_investment_inputs",
        "read_investment_source",
        "read_investment_evidence",
        "cite_investment_evidence",
        "get_context_source_metadata",
        "make_investment_decision",
        "calculate_bid_strategy",
        "analyze_portfolio_fit",
        "draft_investment_packet",
        "prepare_investment_review",
        "investment_review_status",
        "record_investment_packet",
    }
    write = next(
        tool for tool in agent.tools if getattr(tool, "name", "") == "record_investment_packet"
    )
    assert write._require_confirmation is True
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction
    assert "enrolled human" in agent.instruction


def test_discovery_uses_operator_selected_backend_without_resolving_credentials():
    from app.agent import create_investment_chair_agent

    async def credential():
        raise AssertionError("Discovery must not resolve credentials")

    agent = create_investment_chair_agent(
        backend_config=MCPClientConfig(
            endpoint="https://operator.example/mcp", credential=credential
        )
    )
    status = next(
        tool
        for tool in agent.tools
        if getattr(tool, "__name__", "") == "investment_chair_backend_status"
    )()
    assert status["url"] == "https://operator.example/mcp"
    assert status["independentBackend"] is True
    assert status["reviewBoundary"]["packet"] == "exact-enrolled-human-review-required"
    for key in (
        "investmentApproval", "capitalApproval", "bindingBid", "transactionApproval",
        "professionalAcceptance", "publicationAllowed", "memoryPromotionAllowed",
    ):
        assert status["reviewBoundary"][key] == "unsupported"


def test_agent_module_is_owned_by_investment_chair():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
