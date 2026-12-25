"""Credential and destination controls for the real Geologist role adapter."""

from contextlib import asynccontextmanager
from secrets import token_urlsafe
from types import SimpleNamespace

import mcp
import mcp.client.streamable_http
import pytest

from app import geowiz_mcp


async def assess(file):
    """As an employee does that takes its connection from the host's settings."""
    return await geowiz_mcp.GeologistTools(geowiz_mcp.backend_config()).assess_geowiz_quality(file)


def fake_transport(monkeypatch):
    opened = []

    class Session:
        def __init__(self, transport, **_kwargs):
            self.transport = transport
            self.session = self
            self.protocol_version = "2026-07-28"

        async def __aenter__(self):
            await self.transport.__aenter__()
            return self

        async def __aexit__(self, *error):
            await self.transport.__aexit__(*error)

        async def list_tools(self, **_):
            return SimpleNamespace(
                tools=[
                    SimpleNamespace(
                        name="assess_quality",
                        input_schema={"type": "object"},
                        output_schema=None,
                    )
                ],
                next_cursor=None,
            )

        async def call_tool(self, *_args, **_kwargs):
            return SimpleNamespace(
                content=[], structured_content={"fixture": "transport-control"}, is_error=False
            )

    @asynccontextmanager
    async def transport(url, **kwargs):
        client = kwargs.get("http_client")
        headers = dict(client.headers) if client is not None else kwargs.get("headers", {})
        opened.append((url, headers))
        yield None, None, lambda: None

    monkeypatch.setattr(mcp, "Client", Session)
    monkeypatch.setattr(mcp.client.streamable_http, "streamable_http_client", transport)
    monkeypatch.delenv("GEOWIZ_MCP_ACCESS_TOKEN_FILE", raising=False)
    monkeypatch.delenv("GEOWIZ_MCP_URL", raising=False)
    return opened


def test_default_geowiz_destination_is_the_protected_mcp_route(monkeypatch):
    monkeypatch.delenv("GEOWIZ_MCP_URL", raising=False)
    assert geowiz_mcp.backend_config().endpoint == "http://127.0.0.1:3001/mcp"


def test_a_destination_cannot_hold_credentials(monkeypatch):
    monkeypatch.setenv("GEOWIZ_MCP_URL", "https://operator:secret@example.test/mcp")
    with pytest.raises(RuntimeError, match="endpoint"):
        geowiz_mcp.backend_config()


@pytest.mark.asyncio
async def test_role_resolves_a_dedicated_private_credential_outside_tool_arguments(
    monkeypatch, tmp_path
):
    opened = fake_transport(monkeypatch)
    token = token_urlsafe(32)
    reference = tmp_path / "mcp-token"
    reference.write_text(token)
    reference.chmod(0o600)
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_FILE", str(reference))
    result = await assess("fixture.las")
    assert opened[0][1].get("authorization") == f"Bearer {token}"
    assert result["structuredContent"] == {"fixture": "transport-control"}
    assert result["isError"] is False
    assert token not in repr(result)


@pytest.mark.asyncio
async def test_missing_credential_stops_before_any_connection(monkeypatch):
    opened = fake_transport(monkeypatch)
    with pytest.raises(RuntimeError, match=r"credential|authentication"):
        await assess("fixture.las")
    assert opened == []


@pytest.mark.asyncio
async def test_provider_key_never_substitutes_for_mcp_authority(monkeypatch):
    opened = fake_transport(monkeypatch)
    monkeypatch.setenv("ANTHROPIC_API_KEY", token_urlsafe(32))
    with pytest.raises(RuntimeError, match=r"credential|authentication"):
        await assess("fixture.las")
    assert opened == []


@pytest.mark.asyncio
async def test_remote_plain_http_does_not_receive_the_private_credential(monkeypatch, tmp_path):
    opened = fake_transport(monkeypatch)
    reference = tmp_path / "mcp-token"
    reference.write_text(token_urlsafe(32))
    reference.chmod(0o600)
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_FILE", str(reference))
    monkeypatch.setenv("GEOWIZ_MCP_URL", "http://external.example/mcp")
    with pytest.raises(RuntimeError, match=r"endpoint|HTTPS"):
        await assess("fixture.las")
    assert opened == []
