"""The HTTP qualification mode must leave the installed MCP transport real."""

import importlib.util
from pathlib import Path
from unittest.mock import patch

import httpx2
import pytest

spec = importlib.util.spec_from_file_location(
    "qualification_stdio_peer", Path(__file__).parent / "fixtures/stdio_peer.py"
)
peer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(peer)


@pytest.mark.asyncio
async def test_http_fixture_never_spawns_or_replaces_the_http_client():
    original = httpx2.AsyncClient
    with patch("asyncio.create_subprocess_exec", side_effect=AssertionError("stdio spawned")):
        async with peer.stdio_peer(
            [], token="fixture", mode="http", endpoint="http://127.0.0.1:34567/mcp"
        ):
            assert httpx2.AsyncClient is original


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("mode", "endpoint"),
    [
        ("unknown", "http://127.0.0.1:34567/mcp"),
        ("http", "https://example.org/mcp"),
        ("http", "http://user:password@127.0.0.1:34567/mcp"),
        ("http", "http://127.0.0.1:34567/foreign"),
        ("http", "http://127.0.0.1:34567/mcp?key=secret"),
        ("http", "http://127.0.0.1:34567/mcp#fragment"),
    ],
)
async def test_invalid_fixture_transport_is_rejected_before_dispatch(mode, endpoint):
    with patch("asyncio.create_subprocess_exec", side_effect=AssertionError("stdio spawned")):
        with pytest.raises(ValueError, match="qualification_transport"):
            async with peer.stdio_peer([], token="fixture", mode=mode, endpoint=endpoint):
                pytest.fail("invalid fixture transport admitted")
