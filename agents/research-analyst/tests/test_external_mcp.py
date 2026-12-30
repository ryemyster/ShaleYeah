import asyncio
import json
import socket
import subprocess
import sys
from pathlib import Path
from secrets import token_urlsafe

import pytest
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig

from app.research_mcp import ResearchAnalystTools


def authored_proposal():
    """What the employee writes, and what its server gets for it."""
    authored = json.loads(
        (Path(__file__).parent / "eval/fixtures/provider-proposal.json").read_text()
    )
    sent = {
        "summary": authored["summary"],
        "findings": [
            {
                "questionId": item["questionId"],
                **{key: item["citation"][key] for key in ("documentRef", "sectionId", "quote")},
            }
            for item in authored["findings"]
        ],
    }
    written = [
        {
            "question_id": item["questionId"],
            "document_id": item["documentRef"]["id"],
            "document_revision": item["documentRef"]["revision"],
            "section_id": item["sectionId"],
            "quote": item["quote"],
        }
        for item in sent["findings"]
    ]
    return sent, {"summary": sent["summary"], "findings": written}


@pytest.mark.asyncio
async def test_research_uses_an_independent_compatible_external_packet_service(tmp_path):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    token = token_urlsafe(32)
    token_file = tmp_path / "token"
    token_file.write_text(token)
    token_file.chmod(0o600)
    settings = tmp_path / "peer.json"
    packet = json.loads((Path(__file__).parent / "eval/fixtures/observed-packet.json").read_text())
    sent, written = authored_proposal()
    analysis = {key: packet[key] for key in ("work", "research", "sourceArtifacts")}
    settings.write_text(
        json.dumps(
            {"port": port, "tokenFile": str(token_file), "analysis": analysis, "written": sent}
        )
    )
    settings.chmod(0o600)
    log_file = tmp_path / "peer.log"
    with log_file.open("w") as log:
        peer = subprocess.Popen(
            [
                sys.executable,
                str(Path(__file__).parent / "fixtures/external-mcp.py"),
                str(settings),
            ],
            stdout=log,
            stderr=log,
        )
        try:
            for _ in range(100):
                if peer.poll() is not None:
                    raise AssertionError("Independent Research fixture did not start")
                try:
                    _, writer = await asyncio.open_connection("127.0.0.1", port)
                    writer.close()
                    await writer.wait_closed()
                    break
                except OSError:
                    await asyncio.sleep(0.05)
            else:
                raise AssertionError("External fixture readiness timeout")
            tools = ResearchAnalystTools(
                MCPClientConfig(
                    endpoint=f"http://127.0.0.1:{port}/mcp",
                    credential=FileBearerCredential(token_file),
                    allow_loopback_http=True,
                )
            )
            result = await tools.draft_research_packet("task.research", "r1", written, "r1")
            assert result["isError"] is False
            actual = result["structuredContent"]["analysis"]
            assert actual["fixture"] == "compatible-external-research"
            assert actual["taskRef"] == {"id": "task.research", "revision": "r1"}
            assert actual["research"]["findings"][0]["subject"] == "Acme"
            assert "Acme" in actual["research"]["findings"][0]["citation"]["quote"]
            assert actual["research"]["publicationAllowed"] is False
            assert len(actual["sourceArtifacts"]) == 3
            assert token not in json.dumps(result)
            token_file.write_text(token_urlsafe(32))
            denied = await tools.draft_research_packet("task.research", "r1", written, "r1")
            assert denied["isError"] is True
        finally:
            peer.terminate()
            try:
                peer.wait(timeout=5)
            except subprocess.TimeoutExpired:
                peer.kill()
                peer.wait(timeout=5)
    assert token not in log_file.read_text()
