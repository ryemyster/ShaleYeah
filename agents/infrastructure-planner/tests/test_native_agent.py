from pathlib import Path

from shaleyeah_employee.models import ConfiguredModel
from shaleyeah_mcp import MCPClientConfig


def test_native_infrastructure_agent_owns_citation_and_memo_tools_and_requires_confirmation_for_recording():
    from app.agent import create_infrastructure_planner_agent

    agent = create_infrastructure_planner_agent()
    assert agent.name == "infrastructure_planner"
    assert isinstance(agent.model, ConfiguredModel)
    assert not agent.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", "")) for tool in agent.tools}
    assert names == {
        "infrastructure_planner_backend_status",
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
    }
    write = next(
        tool for tool in agent.tools if getattr(tool, "name", "") == "record_infrastructure_packet"
    )
    assert write._require_confirmation is True
    assert "Stand-alone Agent with Progressive Disclosure (Skills)" in agent.instruction
    assert "enrolled human" in agent.instruction


def test_discovery_uses_operator_selected_backend_without_resolving_credentials():
    from app.agent import create_infrastructure_planner_agent

    async def credential():
        raise AssertionError("Discovery must not resolve credentials")

    agent = create_infrastructure_planner_agent(
        backend_config=MCPClientConfig(
            endpoint="https://operator.example/mcp", credential=credential
        )
    )
    status = next(
        tool
        for tool in agent.tools
        if getattr(tool, "__name__", "") == "infrastructure_planner_backend_status"
    )()
    assert status["url"] == "https://operator.example/mcp"
    assert status["independentBackend"] is True
    assert status["reviewBoundary"]["packet"] == "exact-enrolled-human-review-required"
    for key in (
        "routeApproval", "layoutApproval", "capitalApproval", "operationalApproval", "permitApproval",
        "commercialCommitment", "professionalAcceptance", "memoryPromotionAllowed",
    ):
        assert status["reviewBoundary"][key] == "unsupported"


def test_agent_module_is_owned_by_infrastructure_planner():
    from app import agent

    assert Path(agent.__file__).resolve().is_relative_to(Path(__file__).resolve().parents[1])
