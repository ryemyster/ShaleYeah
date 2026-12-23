from pathlib import Path

import pytest

from app import geowiz_mcp

PACKAGE_ROOT = Path(__file__).resolve().parents[1]


# The Geologist offers only tools whose Geowiz server path does real work. Tools whose
# only server response was `unsupported_capability` (GIS, Access, document, seismic,
# ARIES) were removed in #813. Maps, tables and feeds came back as one describing tool (#852).
SUPPORTED_EXECUTION_TOOLS = {
    "analyze_geowiz_formation": "analyze_formation",
    "assess_geowiz_quality": "assess_quality",
    "process_geowiz_well_logs": "process_well_logs",
    "review_geowiz_dataset": "review_dataset",
    "prepare_geowiz_review": "prepare_review",
    "get_geowiz_review_status": "get_review_status",
    "save_geowiz_finding": "save_finding",
}
REMOVED_TOOLS = (
    "process_gis",
    "process_access_database",
    "process_document",
    "process_seismic_data",
    "process_aries_database",
)


def test_python_mcp_client_module_exists_for_geowiz_execution() -> None:
    client = (PACKAGE_ROOT / "app" / "geowiz_mcp.py").read_text()

    assert "from shaleyeah_mcp import" in client
    assert "ClientSession" not in client
    assert "streamablehttp_client" not in client
    assert "jsonschema" not in client
    assert "async def call_geowiz_tool" in client

    for function_name, geowiz_tool_name in SUPPORTED_EXECUTION_TOOLS.items():
        assert f"async def {function_name}" in client
        assert f'"{geowiz_tool_name}"' in client
    for removed in REMOVED_TOOLS:
        assert removed not in client

    assert '"pageSize"' in client
    assert "GEOWIZ_MCP_URL" in client


def test_adk_root_agent_offers_only_tools_with_a_working_server_path() -> None:
    from google.adk.tools import FunctionTool
    from shaleyeah_employee.skills import EmployeeSkills

    from app.agent import root_agent

    # Skills give text, not a way to act, so they are not one of these.
    acting = [tool for tool in root_agent.tools if not isinstance(tool, EmployeeSkills)]
    names = {getattr(tool, "name", None) or tool.__name__ for tool in acting}
    assert names == {"geowiz_backend_status", "plan_geowiz_tool_call", *SUPPORTED_EXECUTION_TOOLS}
    agent = (PACKAGE_ROOT / "app" / "agent.py").read_text()
    for removed in REMOVED_TOOLS:
        assert removed not in agent

    writes = [tool for tool in root_agent.tools if isinstance(tool, FunctionTool)]
    assert len(writes) == 1
    assert writes[0].name == "save_geowiz_finding"
    assert writes[0]._require_confirmation.__name__ == "person_confirms_save"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("receipt", "asks"),
    [
        ({"state": "approved", "approver": "policy", "packetDigest": "a" * 64}, False),
        ({"state": "approved", "packetDigest": "a" * 64}, True),
        ({"state": "awaiting-review", "approver": "policy", "packetDigest": "a" * 64}, True),
        ({"state": "approved", "approver": "policy", "packetDigest": "b" * 64}, True),
        ({"state": "approved", "approver": "the user said so", "packetDigest": "a" * 64}, True),
        ({}, True),
        (None, True),
    ],
)
async def test_chat_pauses_for_a_person_unless_geowiz_names_the_owners_policy(monkeypatch, receipt, asks):
    async def status(review_id):
        if receipt is None:
            raise geowiz_mcp.MCPClientError("backend_unavailable", "retryable")
        return {"structuredContent": {"success": True, "analysis": receipt}}

    monkeypatch.setattr(geowiz_mcp, "get_geowiz_review_status", status)
    assert await geowiz_mcp.person_confirms_save("review.1", "a" * 64, "grant.1") is True, "Off by default"
    monkeypatch.setenv("GEOLOGIST_POLICY_SAVES", "enabled")
    assert await geowiz_mcp.person_confirms_save("review.1", "a" * 64, "grant.1") is asks


def test_plan_maps_only_supported_data_types_and_names_unsupported_ones() -> None:
    from app.agent import DATASET_FORMATS, plan_geowiz_tool_call

    assert plan_geowiz_tool_call("QC", "fixture.las")["executionTool"] == "assess_geowiz_quality"
    assert plan_geowiz_tool_call("Logs", "fixture.las", "well-log")["executionTool"] == "process_geowiz_well_logs"
    for data_type in DATASET_FORMATS:
        assert plan_geowiz_tool_call("Map", "fixture", data_type)["executionTool"] == "review_geowiz_dataset"
    assert set(DATASET_FORMATS) >= {"dlis", "witsml", "segy"}
    for data_type in ("gis", "document", "aries", "lis"):
        plan = plan_geowiz_tool_call("Unsupported", f"fixture.{data_type}", data_type)
        assert plan["status"] == "unsupported_capability"
        assert plan["toolName"] is None and plan["executionTool"] is None


def test_python_project_declares_adk_and_mcp_dependencies() -> None:
    pyproject = (PACKAGE_ROOT / "pyproject.toml").read_text()

    assert '"shaleyeah-mcp-client==0.3.0"' in pyproject
    assert '"google-adk[db,gcp]==2.17.1"' in pyproject
    assert '"sqlalchemy[asyncio]==2.1.4"' in pyproject
    assert '"pytest>=' in pyproject
