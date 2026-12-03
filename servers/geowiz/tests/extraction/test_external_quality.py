"""A compatible external fixture reads allowed bytes; returning a URI is insufficient."""

import hashlib

import pytest
from external_quality import quality_result


@pytest.mark.asyncio
async def test_external_mcp_advertises_and_returns_client_validated_structured_work(tmp_path):
    import hashlib
    import importlib.util
    import json
    from pathlib import Path
    from types import SimpleNamespace

    from shaleyeah_mcp.results import read_result

    spec = importlib.util.spec_from_file_location(
        "external_mcp_fixture", Path(__file__).with_name("external-mcp.py")
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    source = tmp_path / "source.las"
    source.write_bytes(b"explicit permitted source")
    token = tmp_path / "token"
    token.write_text("fixture-only-access-token")
    config = tmp_path / "external.json"
    config.write_text(
        json.dumps({"sourceFile": str(source), "current": True, "tokenFile": str(token)})
    )
    server = module.build_server(config)
    (tool,) = await server.list_tools()
    assert tool.name == "assess_quality" and tool.output_schema is not None
    result = await server.call_tool(
        "assess_quality",
        {"filePath": str(source), "dataType": "las", "thresholds": {}},
        context=SimpleNamespace(headers={"authorization": "Bearer " + token.read_text()}),
    )
    actual = read_result(result, tool.output_schema)
    assert actual["isError"] is False
    assert actual["structuredContent"]["success"] is True
    assert (
        actual["structuredContent"]["analysis"]["sourceSha256"]
        == hashlib.sha256(source.read_bytes()).hexdigest()
    )


def test_external_quality_reads_the_exact_permitted_file_and_computes_its_digest(tmp_path):
    file = tmp_path / "sample.las"
    file.write_bytes(b"~Version\nVERS. 2.0\n")
    result = quality_result({"sourceFile": str(file), "current": True}, str(file), "las")
    assert result["analysis"]["sourceSha256"] == hashlib.sha256(file.read_bytes()).hexdigest()
    assert result["analysis"]["byteLength"] == file.stat().st_size


@pytest.mark.parametrize("failure", ["foreign-file", "revoked", "wrong-hash"])
def test_external_quality_denies_foreign_revoked_and_changed_source_bytes(tmp_path, failure):
    file = tmp_path / "sample.las"
    file.write_bytes(b"~Version\nVERS. 2.0\n")
    settings = {"sourceFile": str(file), "current": True}
    requested = str(file)
    if failure == "foreign-file":
        other = tmp_path / "foreign.las"
        other.write_bytes(b"private")
        requested = str(other)
    elif failure == "revoked":
        settings["current"] = False
    else:
        settings["sourceArtifact"] = {"evidence": {"hash": {"value": "0" * 64}}}
    with pytest.raises(ValueError, match="source_unavailable"):
        quality_result(settings, requested, "las")
