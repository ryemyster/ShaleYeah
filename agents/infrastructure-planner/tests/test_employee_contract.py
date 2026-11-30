"""Deterministic native definition and installed-dependency controls; not LLM-quality claims."""
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_native_definition_uses_installed_configuration_and_current_role_tools():
    from app import agent

    factory = getattr(agent, "create_infrastructure_planner_agent", None)
    assert callable(factory), "source-bound native employee factory is required"
    native = factory()
    from shaleyeah_employee.models import ConfiguredModel

    assert isinstance(native.model, ConfiguredModel)
    assert native.name == "infrastructure_planner" and not native.sub_agents
    names = {getattr(tool, "__name__", getattr(tool, "name", None)) for tool in native.tools}
    assert {
        "read_infrastructure_inputs", "read_infrastructure_source", "cite_infrastructure_evidence",
        "plan_pipeline", "size_facilities", "estimate_costs", "assess_compliance",
        "draft_infrastructure_packet", "prepare_infrastructure_review", "record_infrastructure_packet",
    } <= names
    assert "plan_surface_tool_call" not in names


def test_employee_declares_its_installable_shared_components():
    config = tomllib.loads((ROOT / "pyproject.toml").read_text())
    for dependency in [
        "shaleyeah-contracts==0.3.0", "shaleyeah-evaluations==0.3.0",
        "shaleyeah-mcp-client==0.3.0", "shaleyeah-employee-runtime[adk]==0.1.0",
    ]:
        assert dependency in config["project"]["dependencies"]
