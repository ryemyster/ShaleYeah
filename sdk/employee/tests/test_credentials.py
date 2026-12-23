"""One owner-scoped credential resolver for model, MCP and source credentials (#815).

Adapters run against fakes (an in-process Vault HTTP transport, a scripted keychain
command and stand-in Google credentials); live secret managers are opt-in elsewhere.
"""

import dataclasses
import datetime
import json
import os
from pathlib import Path

import httpx
import pytest
from shaleyeah_mcp import MCPClientError

from shaleyeah_employee.credentials import (
    CredentialError,
    CredentialResolver,
    FileAdapter,
    GcpIdentityAdapter,
    KeychainAdapter,
    VaultAdapter,
    bearer_credential,
    credential_resolver_from_config,
    model_credential_resolver,
    parse_reference,
)

PARITY = json.loads(
    (Path(__file__).resolve().parents[3] / "contracts/fixtures/credential-parity.json").read_text()
)
OWNER = PARITY["owner"]
VALUE_V1 = "vault-secret-value-version-one"
VALUE_V2 = "vault-secret-value-version-two"


class Clock:
    def __init__(self):
        self.now = 1_000_000.0

    def __call__(self):
        return self.now


def private_file(tmp_path, name, text):
    path = tmp_path / name
    path.write_text(text)
    path.chmod(0o600)
    return path


@pytest.mark.parametrize("case", PARITY["cases"], ids=lambda case: case["reference"])
def test_reference_parsing_matches_the_shared_parity_fixture(case):
    if "error" in case:
        with pytest.raises(CredentialError) as error:
            parse_reference(case["reference"], OWNER)
        assert error.value.code == case["error"]
        assert case["reference"] not in str(error.value)
    else:
        parsed = parse_reference(case["reference"], OWNER)
        assert dataclasses.asdict(parsed) == case["parsed"]


class VaultFake:
    """Vault KV v2 read API: the current version of a secret, or 404 once destroyed."""

    def __init__(self):
        self.versions = {"operator-demo/employee.geologist/synthesis": [VALUE_V1]}
        self.calls = 0
        self.down = False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls += 1
        if self.down:
            raise httpx.ConnectError("vault unreachable")
        assert request.headers["X-Vault-Token"] == "vault-token-fixture"
        path = request.url.path.removeprefix("/v1/secret/data/")
        versions = self.versions.get(path)
        if not versions:
            return httpx.Response(404, json={"errors": []})
        return httpx.Response(200, json={"data": {
            "data": {"value": versions[-1], "apiKey": "field-value-fixture"},
            "metadata": {"version": len(versions), "created_time": "2026-12-01T00:00:00Z"},
        }})


def vault_resolver(tmp_path, fake, clock, events, **options):
    token = private_file(tmp_path, "vault-token", "vault-token-fixture\n")
    adapter = VaultAdapter(
        "http://127.0.0.1:8200", f"file:{token}", transport=httpx.MockTransport(fake)
    )
    return CredentialResolver({"vault": adapter}, clock=clock, audit=events.append, ttl_seconds=60, **options)


@pytest.mark.asyncio
async def test_vault_rotation_uses_the_new_version_after_the_cache_ttl_without_a_restart(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    resolver = vault_resolver(tmp_path, fake, clock, events)
    reference = "secret:vault/operator-demo/employee.geologist/synthesis"
    assert await resolver.resolve(OWNER, reference, "synthesis") == VALUE_V1
    fake.versions["operator-demo/employee.geologist/synthesis"].append(VALUE_V2)
    clock.now += 30
    assert await resolver.resolve(OWNER, reference, "synthesis") == VALUE_V1, "cached within the TTL"
    assert fake.calls == 1
    clock.now += 31
    resolved = await resolver.resolve_credential(OWNER, reference, "synthesis")
    assert resolved.value == VALUE_V2 and resolved.version == "2"
    first, cached, second = events
    assert cached["cached"] is True and cached["fingerprint"] == first["fingerprint"], "each use is attributed"
    assert first["outcome"] == second["outcome"] == "resolved"
    assert first["fingerprint"] != second["fingerprint"] and second["rotated"] is True
    assert (first["version"], second["version"]) == ("1", "2")
    serialized = json.dumps(events)
    assert VALUE_V1 not in serialized and VALUE_V2 not in serialized and reference not in serialized


@pytest.mark.asyncio
async def test_revocation_and_outage_fail_closed_after_the_ttl_with_no_stale_value(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    resolver = vault_resolver(tmp_path, fake, clock, events)
    reference = "secret:vault/operator-demo/employee.geologist/synthesis"
    await resolver.resolve(OWNER, reference, "synthesis")
    fake.versions.clear()
    clock.now += 61
    with pytest.raises(CredentialError) as revoked:
        await resolver.resolve(OWNER, reference, "synthesis")
    assert revoked.value.code == "credential_unavailable"
    fake.down = True
    clock.now += 61
    os.environ["GEMINI_API_KEY"] = "environment-key-must-never-be-used"
    try:
        with pytest.raises(CredentialError) as outage:
            await resolver.resolve(OWNER, reference, "synthesis")
    finally:
        del os.environ["GEMINI_API_KEY"]
    assert outage.value.code == "credential_unavailable"
    assert [event["outcome"] for event in events] == ["resolved", "unavailable", "unavailable"]


@pytest.mark.asyncio
async def test_a_vault_field_and_invalidate_force_a_fresh_read(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    resolver = vault_resolver(tmp_path, fake, clock, events)
    field_reference = "secret:vault/operator-demo/employee.geologist/synthesis#apiKey"
    assert await resolver.resolve(OWNER, field_reference, "synthesis") == "field-value-fixture"
    resolver.invalidate(OWNER, field_reference)
    await resolver.resolve(OWNER, field_reference, "synthesis")
    assert fake.calls == 2


@pytest.mark.asyncio
async def test_cross_owner_and_unknown_purpose_are_denied_and_audited_without_values(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    resolver = vault_resolver(tmp_path, fake, clock, events)
    foreign = "secret:vault/other-customer/employee.geologist/synthesis"
    with pytest.raises(CredentialError) as denied:
        await resolver.resolve(OWNER, foreign, "synthesis")
    assert denied.value.code == "credential_denied"
    with pytest.raises(CredentialError) as purpose:
        await resolver.resolve(OWNER, "secret:vault/operator-demo/employee.geologist/synthesis", "billing")
    assert purpose.value.code == "credential_denied"
    assert fake.calls == 0
    assert [event["outcome"] for event in events] == ["denied", "denied"]
    assert foreign not in json.dumps(events)
    assert all("fingerprint" not in event for event in events)


@pytest.mark.asyncio
async def test_an_unconfigured_backend_and_a_failing_audit_sink_fail_closed(tmp_path):
    with pytest.raises(CredentialError) as missing:
        await CredentialResolver({}).resolve(OWNER, "secret:keychain/operator-demo/employee.geologist/agent", "agent")
    assert missing.value.code == "credential_unavailable"

    def broken(_event):
        raise OSError("audit disk full")

    key = private_file(tmp_path, "agent-key", "file-key-fixture-value\n")
    resolver = CredentialResolver({"file": FileAdapter()}, audit=broken)
    with pytest.raises(CredentialError) as audit:
        await resolver.resolve(OWNER, f"file:{key}", "agent")
    assert audit.value.code == "credential_unavailable"


@pytest.mark.asyncio
async def test_file_references_keep_working_for_local_development_and_reject_bad_values(tmp_path):
    events = []
    resolver = CredentialResolver({"file": FileAdapter()}, audit=events.append)
    key = private_file(tmp_path, "agent-key", "file-key-fixture-value\n")
    assert await resolver.resolve(OWNER, f"file:{key}", "agent") == "file-key-fixture-value"
    assert events[0]["backend"] == "file" and len(events[0]["fingerprint"]) == 16
    spaced = private_file(tmp_path, "spaced", "has a space inside\n")
    with pytest.raises(CredentialError):
        await resolver.resolve(OWNER, f"file:{spaced}", "agent")
    loose = private_file(tmp_path, "loose", "file-key-fixture-value\n")
    loose.chmod(0o644)
    with pytest.raises(CredentialError):
        await resolver.resolve(OWNER, f"file:{loose}", "agent")


@pytest.mark.asyncio
async def test_only_a_data_source_may_use_a_several_line_value_and_only_a_private_key(tmp_path):
    resolver = CredentialResolver({"file": FileAdapter()})

    def pem(label, body):
        return f"-----BEGIN {label}-----\n{body}\n-----END {label}-----"

    async def resolve(value, purpose):
        return await resolver.resolve(OWNER, f"file:{private_file(tmp_path, f'key-{abs(hash(value))}', value)}", purpose)

    for label in ("PRIVATE KEY", "OPENSSH PRIVATE KEY"):
        key = pem(label, "Zml4dHVyZQ==\nZml4dHVyZQ==")
        assert await resolve(key + "\n", "source") == key
        for purpose in ("agent", "synthesis", "tool", "mcp"):
            with pytest.raises(CredentialError):
                await resolve(key, purpose)
    for value in (
        pem("CERTIFICATE", "Zml4dHVyZQ=="),
        pem("PRIVATE KEY", "header: injected"),
        pem("PRIVATE KEY", ""),
        pem("PRIVATE KEY", "Zml4dHVyZQ==") + "\nextra-line",
        "two-lines\nof-text",
    ):
        with pytest.raises(CredentialError):
            await resolve(value, "source")


@pytest.mark.asyncio
async def test_old_keys_and_soon_expiring_credentials_raise_health_warnings(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    clock.now = datetime.datetime(2027, 6, 1, tzinfo=datetime.UTC).timestamp()
    resolver = vault_resolver(tmp_path, fake, clock, events, max_age_days=90)
    await resolver.resolve(OWNER, "secret:vault/operator-demo/employee.geologist/synthesis", "synthesis")
    assert events[0]["ageDays"] >= 180 and events[0]["warning"] == "key_age"


@pytest.mark.asyncio
async def test_os_keychain_reads_through_the_platform_command(monkeypatch):
    calls = []

    async def run(command):
        calls.append(command)
        return "keychain-secret-fixture\n"

    for platform, program in (("darwin", "security"), ("linux", "secret-tool")):
        resolver = CredentialResolver({"keychain": KeychainAdapter(platform=platform, run=run)})
        value = await resolver.resolve(OWNER, "secret:keychain/operator-demo/employee.geologist/agent", "agent")
        assert value == "keychain-secret-fixture"
        assert calls[-1][0] == program
        assert "operator-demo/employee.geologist/agent" in calls[-1]
    with pytest.raises(CredentialError):
        await CredentialResolver({"keychain": KeychainAdapter(platform="win32", run=run)}).resolve(
            OWNER, "secret:keychain/operator-demo/employee.geologist/agent", "agent"
        )


class GoogleCredentials:
    """Stand-in for google.auth credentials: refresh() mints a short-lived token."""

    def __init__(self, clock):
        self.clock = clock
        self.token = None
        self.expiry = None
        self.refreshes = 0

    def refresh(self, _request):
        self.refreshes += 1
        self.token = f"short-lived-token-{self.refreshes}"
        # google-auth reports expiry as a naive UTC datetime.
        self.expiry = datetime.datetime.fromtimestamp(self.clock() + 300, datetime.UTC).replace(tzinfo=None)


@pytest.mark.asyncio
async def test_keyless_cloud_identity_uses_short_lived_tokens_and_no_stored_key():
    clock = Clock()
    google = GoogleCredentials(clock)
    adapter = GcpIdentityAdapter(credentials_factory=lambda scopes: (google, "project-fixture"))
    events = []
    resolver = CredentialResolver({"gcp": adapter}, clock=clock, audit=events.append, ttl_seconds=600)
    reference = "identity:gcp/operator-demo/employee.geologist"
    assert await resolver.resolve(OWNER, reference, "agent") == "short-lived-token-1"
    clock.now += 200
    assert await resolver.resolve(OWNER, reference, "agent") == "short-lived-token-1"
    clock.now += 80  # within 30 s of the token's expiry: refresh, even though the TTL is longer
    assert await resolver.resolve(OWNER, reference, "agent") == "short-lived-token-2"
    assert events[0]["backend"] == "gcp" and events[0]["expiresInSeconds"] == 300


def test_private_configuration_builds_the_configured_adapters(tmp_path):
    token = private_file(tmp_path, "vault-token", "vault-token-fixture\n")
    config = private_file(tmp_path, "credentials.json", json.dumps({
        "version": "0.1.0",
        "ttlSeconds": 30,
        "maxAgeDays": 60,
        "vault": {"address": "https://vault.example:8200", "mount": "kv", "tokenRef": f"file:{token}"},
        "keychain": {"enabled": True},
        "gcp": {"enabled": True},
        "auditFile": str(tmp_path / "credential-audit.jsonl"),
    }))
    resolver = credential_resolver_from_config(str(config))
    assert sorted(resolver.backends) == ["file", "gcp", "keychain", "vault"]
    for bad in (
        {"version": "0.1.0", "vault": {"address": "http://vault.example", "tokenRef": f"file:{token}"}},
        {"version": "0.1.0", "unknown": True},
        {"version": "0.1.0", "ttlSeconds": 0},
    ):
        path = private_file(tmp_path, "bad.json", json.dumps(bad))
        with pytest.raises(CredentialError):
            credential_resolver_from_config(str(path))
    exposed = private_file(tmp_path, "exposed.json", json.dumps({"version": "0.1.0"}))
    exposed.chmod(0o644)
    with pytest.raises(CredentialError):
        credential_resolver_from_config(str(exposed))


@pytest.mark.asyncio
async def test_the_audit_file_records_fingerprints_only(tmp_path):
    audit = tmp_path / "credential-audit.jsonl"
    key = private_file(tmp_path, "agent-key", "file-key-fixture-value\n")
    config = private_file(tmp_path, "credentials.json", json.dumps({"version": "0.1.0", "auditFile": str(audit)}))
    resolver = credential_resolver_from_config(str(config))
    await resolver.resolve(OWNER, f"file:{key}", "agent")
    line = audit.read_text()
    assert "file-key-fixture-value" not in line and str(key) not in line
    assert json.loads(line)["outcome"] == "resolved"
    assert audit.stat().st_mode & 0o077 == 0


@pytest.mark.asyncio
async def test_a_failed_audit_never_leaves_an_unaudited_value_in_the_cache(tmp_path):
    def broken(_event):
        raise OSError("audit disk full")

    key = private_file(tmp_path, "agent-key", "file-key-fixture-value\n")
    resolver = CredentialResolver({"file": FileAdapter()}, audit=broken)
    for _attempt in range(2):
        with pytest.raises(CredentialError) as error:
            await resolver.resolve(OWNER, f"file:{key}", "agent")
        assert error.value.code == "credential_unavailable"


@pytest.mark.asyncio
async def test_a_model_profile_resolves_only_for_the_employee_it_is_bound_to(tmp_path):
    key = private_file(tmp_path, "agent-key", "file-key-fixture-value\n")
    resolve = model_credential_resolver(OWNER, CredentialResolver({"file": FileAdapter()}))
    assert await resolve(OWNER, f"file:{key}", "agent") == "file-key-fixture-value"
    with pytest.raises(CredentialError) as denied:
        await resolve({**OWNER, "employeeId": "employee.economist"}, f"file:{key}", "agent")
    assert denied.value.code == "credential_denied"


@pytest.mark.asyncio
async def test_the_mcp_client_bearer_uses_the_resolver_and_fails_as_missing_authentication(tmp_path):
    fake, clock, events = VaultFake(), Clock(), []
    resolver = vault_resolver(tmp_path, fake, clock, events)
    bearer = bearer_credential(resolver, OWNER, "secret:vault/operator-demo/employee.geologist/synthesis")
    assert await bearer() == VALUE_V1
    assert events[0]["purpose"] == "mcp"
    fake.versions.clear()
    clock.now += 61
    with pytest.raises(MCPClientError) as missing:
        await bearer()
    assert missing.value.code == "authentication_required"
    assert "vault" not in str(missing.value)
