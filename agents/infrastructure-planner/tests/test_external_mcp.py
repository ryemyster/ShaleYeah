import json
import sys
from pathlib import Path
from secrets import token_urlsafe

import pytest
from fixtures.stdio_peer import stdio_peer
from shaleyeah_mcp import MCPClientConfig, MCPClientError

from app.infrastructure_mcp import InfrastructurePlannerTools


@pytest.mark.asyncio
async def test_installed_client_uses_a_separate_compatible_mcp_peer(tmp_path):
    root = Path(__file__).parent
    packet = json.loads((root / "eval/fixtures/observed-packet.json").read_text())
    proposal = json.loads((root / "eval/fixtures/provider-proposal.json").read_text())
    settings = tmp_path / "peer.json"
    settings.write_text(
        json.dumps(
            {
                "analysis": {key: packet[key] for key in ("work", "infrastructure", "sourceArtifacts")},
                "proposal": proposal,
            }
        )
    )
    settings.chmod(0o600)
    token = token_urlsafe(32)
    current = token

    async def credential():
        return current

    async with stdio_peer(
        [sys.executable, str(root / "fixtures/external-mcp.py"), str(settings)], token=token
    ):
        tools = InfrastructurePlannerTools(
            MCPClientConfig(endpoint="https://external-fixture.invalid/mcp", credential=credential)
        )
        result = await tools.draft_infrastructure_packet("task.infrastructure", "r1", json.dumps(proposal))
        assert result["isError"] is False
        actual = result["structuredContent"]["analysis"]
        assert actual["fixture"] == "compatible-external-infrastructure"
        assert actual["infrastructure"]["options"][0]["costs"]["total"] == "2050000.00"
        assert actual["infrastructure"]["professionalAcceptance"] is False
        assert len(actual["sourceArtifacts"]) == 3
        assert token not in json.dumps(result)
        current = token_urlsafe(32)
        with pytest.raises(MCPClientError):
            await tools.draft_infrastructure_packet("task.infrastructure", "r1", json.dumps(proposal))
