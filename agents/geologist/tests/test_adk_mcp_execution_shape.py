from pathlib import Path

import pytest
from shaleyeah_employee import role_tools

PACKAGE_ROOT = Path(__file__).resolve().parents[1]


# The Geologist offers only tools whose Geowiz server path does real work. Tools whose
# only server response was `unsupported_capability` (GIS, Access, document, seismic,
# ARIES) were removed in #813. Maps, tables and feeds came back as one describing tool (#852).
SUPPORTED_EXECUTION_TOOLS = {
    "analyze_geowiz_formation": "analyze_formation",
    "assess_geowiz_quality": "assess_quality",
    "process_geowiz_well_logs": "process_well_logs",
    "review_geowiz_dataset": "review_dataset",
    "draft_geowiz_finding": "draft_finding",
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


def test_adk_root_agent_offers_only_tools_with_a_working_server_path() -> None:
    from google.adk.tools import FunctionTool
    from shaleyeah_employee.skills import EmployeeSkills

    from app.agent import root_agent

    # Skills give text, not a way to act, so they are not one of these.
    acting = [tool for tool in root_agent.tools if not isinstance(tool, EmployeeSkills)]
    names = {getattr(tool, "name", None) or tool.__name__ for tool in acting}
    assert names == set(SUPPORTED_EXECUTION_TOOLS), "every tool reaches Geowiz (#1166)"
    client = (PACKAGE_ROOT / "app" / "geowiz_mcp.py").read_text()
    for removed in REMOVED_TOOLS:
        assert removed not in client

    writes = [tool for tool in root_agent.tools if isinstance(tool, FunctionTool)]
    assert len(writes) == 1
    assert writes[0].name == "save_geowiz_finding"
    assert writes[0]._require_confirmation.__name__ == "person_confirms_save"


@pytest.mark.asyncio
async def test_a_finding_that_the_owners_policy_approved_is_saved_without_a_pause(monkeypatch):
    from app.agent import create_geologist_agent

    async def answer(_config, name, arguments, **_options):
        assert (name, arguments) == ("get_review_status", {"reviewId": "review.1"})
        receipt = {"state": "approved", "approver": "policy", "packetDigest": "a" * 64}
        return {"structuredContent": {"success": True, "analysis": receipt}}

    monkeypatch.setattr(role_tools, "call_tool", answer)
    tools = create_geologist_agent().tools
    save = next(tool for tool in tools if getattr(tool, "name", "") == "save_geowiz_finding")
    exact = {"review_id": "review.1", "packet_digest": "a" * 64, "grant_id": "grant.1"}
    assert await save._require_confirmation(**exact) is True, "Off by default"
    monkeypatch.setenv("GEOLOGIST_POLICY_SAVES", "enabled")
    assert await save._require_confirmation(**exact) is False
