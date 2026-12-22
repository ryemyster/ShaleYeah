"""Host credential setup: model and Geowiz credentials through one owner-scoped resolver (#815)."""

import json

import pytest
from shaleyeah_employee.credentials import CredentialError
from shaleyeah_mcp import MCPClientError
from test_model_provider import configuration

from app.host_credentials import host_credential_options

MODEL_KEY = "model-key-fixture-value"
BEARER = "geowiz-bearer-fixture-value"


@pytest.fixture
def host(tmp_path, monkeypatch):
    for name in ("GEOLOGIST_CREDENTIAL_CONFIG_FILE", "GEOWIZ_MCP_ACCESS_TOKEN_REF", "GEOWIZ_MCP_ACCESS_TOKEN_FILE"):
        monkeypatch.delenv(name, raising=False)

    def private(name, text):
        path = tmp_path / name
        path.write_text(text)
        path.chmod(0o600)
        return path

    return private


def configure(host, tmp_path, monkeypatch):
    audit = tmp_path / "credential-audit.jsonl"
    settings = host("credentials.json", json.dumps({"version": "0.1.0", "auditFile": str(audit)}))
    monkeypatch.setenv("GEOLOGIST_CREDENTIAL_CONFIG_FILE", str(settings))
    return audit


def test_without_a_credential_configuration_the_existing_file_setup_is_unchanged(host):
    assert host_credential_options(configuration()) == {}


@pytest.mark.asyncio
async def test_model_and_geowiz_credentials_share_the_audited_resolver(host, tmp_path, monkeypatch):
    audit = configure(host, tmp_path, monkeypatch)
    key, token = host("model-key", MODEL_KEY), host("bearer", BEARER)
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_REF", f"file:{token}")
    config = configuration()
    options = host_credential_options(config)
    owner = config.agent["owner"]
    assert await options["resolve_credential"](owner, f"file:{key}", "agent") == MODEL_KEY
    assert await options["backend_config"].credential() == BEARER
    with pytest.raises(CredentialError, match="credential_denied"):
        await options["resolve_credential"]({**owner, "employeeId": "another"}, f"file:{key}", "agent")
    lines = audit.read_text()
    assert [json.loads(line)["purpose"] for line in lines.splitlines()] == ["agent", "mcp"]
    assert MODEL_KEY not in lines and BEARER not in lines


@pytest.mark.asyncio
async def test_a_bearer_reference_for_another_employee_is_denied(host, tmp_path, monkeypatch):
    configure(host, tmp_path, monkeypatch)
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_REF", "secret:vault/other-customer/other/bearer")
    options = host_credential_options(configuration())
    with pytest.raises(MCPClientError, match="authentication"):
        await options["backend_config"].credential()


def test_ambiguous_or_incomplete_setup_stops_at_startup(host, tmp_path, monkeypatch):
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_REF", "file:/private/token")
    with pytest.raises(MCPClientError):  # A reference needs a configured resolver.
        host_credential_options(configuration())
    configure(host, tmp_path, monkeypatch)
    with pytest.raises(MCPClientError):  # The owner comes from the model profile.
        host_credential_options(None)
    monkeypatch.setenv("GEOWIZ_MCP_ACCESS_TOKEN_FILE", "/private/token")
    with pytest.raises(MCPClientError):  # Two bearer sources: refuse to guess.
        host_credential_options(configuration())
