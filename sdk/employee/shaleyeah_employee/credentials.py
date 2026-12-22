"""Owner-scoped credential references, resolved through one interface (#815).

Configuration never holds a credential value. It holds a reference, and this module
turns the reference into a value only at the moment of use:

    file:/abs/path                                  a private local file (development)
    secret:vault/<customer>/<employee>/<name>[#field]   HashiCorp Vault KV v2
    secret:keychain/<customer>/<employee>/<name>     the OS keychain (local development)
    identity:gcp/<customer>/<employee>               keyless Google workload identity

The customer and employee in a `secret:` or `identity:` reference must be the caller's
own, so one employee can never resolve another's credential. Values are read again
after a short cache TTL, so a rotated key is picked up without a restart and a revoked
one stops working within the TTL. A failing backend fails closed; there is never an
environment-variable fallback. Every use, cached or fetched, is audited with a fingerprint
(a short hash) so usage can be counted per key version; never the value or the reference.
"""

from __future__ import annotations

import asyncio
import datetime
import hashlib
import inspect
import ipaddress
import json
import os
import re
import stat
import sys
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, Protocol
from urllib.parse import urlsplit

from shaleyeah_mcp import MCPClientError

PURPOSES = frozenset({"agent", "synthesis", "judge", "source", "tool", "mcp"})
_SEGMENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")
_SECRET_BACKENDS = frozenset({"vault", "keychain"})
_IDENTITY_PROVIDERS = frozenset({"gcp"})
_FETCH_TIMEOUT_SECONDS = 10
# The one value with several lines: an unencrypted private key, such as an SFTP login.
_PRIVATE_KEY = re.compile(
    r"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----\n(?:[A-Za-z0-9+/=]+\n)+-----END (?:[A-Z]+ )?PRIVATE KEY-----"
)
_EXPIRY_SKEW_SECONDS = 30
_KEYCHAIN_SERVICE = "shaleyeah"
# Bounded so a long-running host cannot accumulate unlimited cached credentials.
_MAX_CACHE_ENTRIES = 128


class CredentialError(RuntimeError):
    """A safe failure: the message is only the code, never a reference or a value."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class Reference:
    scheme: str
    backend: str
    path: str
    field: str | None = None

    def as_dict(self) -> dict[str, str | None]:
        return {"scheme": self.scheme, "backend": self.backend, "path": self.path, "field": self.field}


def _owned(customer: str, employee: str, owner: Mapping[str, str]) -> None:
    if customer != owner.get("customerId") or employee != owner.get("employeeId"):
        raise CredentialError("credential_denied")


def _usable_value(value: Any, purpose: str) -> bool:
    """Keys and tokens are one word, so a stray line cannot end up in a header or a log."""
    if not isinstance(value, str) or not 8 <= len(value) <= 8192:
        return False
    return not any(c.isspace() for c in value) or (purpose == "source" and bool(_PRIVATE_KEY.fullmatch(value)))


def parse_reference(reference: str, owner: Mapping[str, str]) -> Reference:
    """Parse a reference and check it belongs to `owner` (same rules as the TypeScript SDK)."""
    if not isinstance(reference, str) or not 1 <= len(reference) <= 512 or any(c.isspace() for c in reference):
        raise CredentialError("invalid_reference")
    scheme, separator, rest = reference.partition(":")
    if not separator:
        raise CredentialError("invalid_reference")
    if scheme == "file":
        if not rest.startswith("/") or ".." in rest.split("/"):
            raise CredentialError("invalid_reference")
        return Reference("file", "file", rest)
    if scheme == "secret":
        body, hashed, field_name = rest.partition("#")
        parts = body.split("/")
        if len(parts) < 4 or parts[0] not in _SECRET_BACKENDS or not all(_SEGMENT.fullmatch(p) for p in parts[1:]):
            raise CredentialError("invalid_reference")
        # Only Vault secrets hold several named fields; a keychain item is one value.
        if hashed and (parts[0] != "vault" or not _SEGMENT.fullmatch(field_name)):
            raise CredentialError("invalid_reference")
        _owned(parts[1], parts[2], owner)
        return Reference("secret", parts[0], "/".join(parts[1:]), field_name or ("value" if parts[0] == "vault" else None))
    if scheme == "identity":
        parts = rest.split("/")
        if len(parts) != 3 or parts[0] not in _IDENTITY_PROVIDERS or not all(_SEGMENT.fullmatch(p) for p in parts[1:]):
            raise CredentialError("invalid_reference")
        _owned(parts[1], parts[2], owner)
        return Reference("identity", parts[0], "/".join(parts[1:]))
    raise CredentialError("invalid_reference")


@dataclass(frozen=True)
class Secret:
    value: str = field(repr=False)
    version: str | None = None
    created_at: float | None = None
    expires_at: float | None = None


class Adapter(Protocol):
    async def fetch(self, reference: Reference) -> Secret: ...


@dataclass(frozen=True)
class ResolvedCredential:
    value: str = field(repr=False)
    version: str | None
    fingerprint: str
    expires_at: float


def fingerprint(value: str) -> str:
    """A short, non-reversible identifier for audit and usage accounting."""
    return hashlib.sha256(value.encode()).hexdigest()[:16]


def _read_private_text(path: str, maximum: int = 65_536) -> str:
    """Read an owner-only regular file without following links."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_uid != os.getuid():
            raise ValueError("private file policy")
        data = os.read(fd, maximum + 1)
        if len(data) > maximum:
            raise ValueError("file too large")
        return data.decode("utf-8")
    finally:
        os.close(fd)


class FileAdapter:
    """Development credentials in owner-only local files (the existing `file:` behaviour)."""

    async def fetch(self, reference: Reference) -> Secret:
        return Secret(value=(await asyncio.to_thread(_read_private_text, reference.path, 4096)).strip())


def _loopback(host: str | None) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host or "").is_loopback
    except ValueError:
        return False


def _https_or_loopback(address: str) -> str:
    parts = urlsplit(address)
    if parts.scheme != "https" and not (parts.scheme == "http" and _loopback(parts.hostname)):
        raise CredentialError("invalid_configuration")
    return address.rstrip("/")


class VaultAdapter:
    """HashiCorp Vault KV version 2. Reads the current version on every fetch, so rotation
    is picked up after the resolver's TTL; a destroyed secret (404) fails closed."""

    def __init__(self, address: str, token_ref: str, *, mount: str = "secret", transport: Any = None):
        self._address = _https_or_loopback(address)
        if not token_ref.startswith("file:/") or not _SEGMENT.fullmatch(mount):
            raise CredentialError("invalid_configuration")
        self._token_path = token_ref[5:]
        self._mount = mount
        self._transport = transport

    async def fetch(self, reference: Reference) -> Secret:
        import httpx

        token = (await asyncio.to_thread(_read_private_text, self._token_path, 4096)).strip()
        url = f"{self._address}/v1/{self._mount}/data/{reference.path}"
        async with httpx.AsyncClient(transport=self._transport, timeout=_FETCH_TIMEOUT_SECONDS, follow_redirects=False) as client:
            response = await client.get(url, headers={"X-Vault-Token": token})
        response.raise_for_status()
        data = response.json()["data"]
        metadata = data.get("metadata") or {}
        created = metadata.get("created_time")
        return Secret(
            value=data["data"][reference.field],
            version=str(metadata["version"]) if metadata.get("version") is not None else None,
            created_at=datetime.datetime.fromisoformat(created).timestamp() if created else None,
        )


async def _run_command(command: list[str]) -> str:
    process = await asyncio.create_subprocess_exec(
        *command, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL
    )
    try:
        stdout, _ = await process.communicate()
    except asyncio.CancelledError:
        # A locked keychain can wait for a prompt; do not leave the helper running.
        process.kill()
        await process.wait()
        raise
    if process.returncode != 0:
        raise RuntimeError("keychain lookup failed")
    return stdout.decode("utf-8")


class KeychainAdapter:
    """The operating system's keychain, for local development: macOS `security` or the
    Linux Secret Service (`secret-tool`). Items use service "shaleyeah" and the reference
    path (customer/employee/name) as the account."""

    def __init__(self, *, platform: str = sys.platform, run: Callable[[list[str]], Awaitable[str]] = _run_command):
        self._platform = platform
        self._run = run

    async def fetch(self, reference: Reference) -> Secret:
        if self._platform == "darwin":
            command = ["security", "find-generic-password", "-s", _KEYCHAIN_SERVICE, "-a", reference.path, "-w"]
        elif self._platform.startswith("linux"):
            command = ["secret-tool", "lookup", "service", _KEYCHAIN_SERVICE, "account", reference.path]
        else:
            raise RuntimeError("no supported keychain on this platform")
        return Secret(value=(await self._run(command)).strip())


def _google_default(scopes):
    import google.auth

    return google.auth.default(scopes=scopes)


class GcpIdentityAdapter:
    """Keyless Google Cloud identity: Application Default Credentials (workload identity,
    the metadata server or workload identity federation) mint a short-lived OAuth2 access
    token. No key is stored or read; the deployment's service account is the identity."""

    def __init__(self, *, credentials_factory: Callable = _google_default,
                 scopes: tuple[str, ...] = ("https://www.googleapis.com/auth/cloud-platform",)):
        self._factory = credentials_factory
        self._scopes = list(scopes)
        self._credentials = None

    async def fetch(self, reference: Reference) -> Secret:
        if self._credentials is None:
            self._credentials, _project = await asyncio.to_thread(self._factory, self._scopes)
        await asyncio.to_thread(self._credentials.refresh, _google_request())
        expiry = self._credentials.expiry
        expires_at = expiry.replace(tzinfo=datetime.UTC).timestamp() if expiry else None
        return Secret(value=self._credentials.token, version="token", expires_at=expires_at)


def _google_request():
    try:
        from google.auth.transport.requests import Request
    except ImportError:  # pragma: no cover - google-auth[requests] is a declared dependency
        return None
    return Request()


AuditSink = Callable[[dict[str, Any]], Any]


class CredentialResolver:
    """Resolve references for one process. Safe to share between employees: the owner is
    checked on every call and cached values are keyed by owner, purpose and reference."""

    def __init__(self, adapters: Mapping[str, Adapter], *, ttl_seconds: float = 60, max_age_days: int = 90,
                 audit: AuditSink | None = None, clock: Callable[[], float] = time.time):
        self._adapters = dict(adapters)
        self._ttl = ttl_seconds
        self._max_age_days = max_age_days
        self._audit = audit
        self._clock = clock
        self._cache: OrderedDict[tuple, tuple[ResolvedCredential, float]] = OrderedDict()
        self._last_fingerprint: dict[tuple, str] = {}

    @property
    def backends(self) -> list[str]:
        return list(self._adapters)

    async def resolve(self, owner: Mapping[str, str], reference: str, purpose: str) -> str:
        """Drop-in for the model runtime's `resolve_credential(owner, reference, purpose)`."""
        return (await self.resolve_credential(owner, reference, purpose)).value

    def invalidate(self, owner: Mapping[str, str], reference: str) -> None:
        """Forget a cached value, for example after the provider rejected it."""
        for key in [k for k in self._cache if k[:2] == (owner.get("customerId"), owner.get("employeeId")) and k[3] == reference]:
            del self._cache[key]

    async def resolve_credential(self, owner: Mapping[str, str], reference: str, purpose: str) -> ResolvedCredential:
        event = {
            "kind": "credential.resolution",
            "owner": {"customerId": owner.get("customerId"), "employeeId": owner.get("employeeId")},
            "purpose": purpose,
            "referenceDigest": fingerprint(reference) if isinstance(reference, str) else None,
        }
        try:
            if purpose not in PURPOSES:
                raise CredentialError("credential_denied")
            parsed = parse_reference(reference, owner)
        except CredentialError as error:
            await self._record({**event, "outcome": "denied" if error.code == "credential_denied" else "invalid"})
            raise
        event["backend"] = parsed.backend
        key = (owner.get("customerId"), owner.get("employeeId"), purpose, reference)
        now = self._clock()
        cached = self._cache.get(key)
        if cached and cached[1] > now:
            self._cache.move_to_end(key)
            await self._record({**event, "outcome": "resolved", "cached": True,
                                "fingerprint": cached[0].fingerprint, "version": cached[0].version})
            return cached[0]
        try:
            adapter = self._adapters[parsed.backend]
            async with asyncio.timeout(_FETCH_TIMEOUT_SECONDS):
                secret = await adapter.fetch(parsed)
            if not _usable_value(secret.value, purpose):
                raise ValueError("unusable credential value")
        except Exception:
            self._cache.pop(key, None)
            await self._record({**event, "outcome": "unavailable"})
            raise CredentialError("credential_unavailable") from None
        resolved = self._resolved(secret, now)
        previous = self._last_fingerprint.get(key)
        # Record before caching: if the audit fails, the next call must not find a cached value.
        self._cache.pop(key, None)
        await self._record({**event, **self._health(secret, now), "outcome": "resolved", "cached": False,
                            "fingerprint": resolved.fingerprint, "version": secret.version,
                            "rotated": previous is not None and previous != resolved.fingerprint})
        self._store(key, resolved)
        return resolved

    def _resolved(self, secret: Secret, now: float) -> ResolvedCredential:
        valid_until = now + self._ttl
        if secret.expires_at is not None:
            valid_until = min(valid_until, secret.expires_at - _EXPIRY_SKEW_SECONDS)
        return ResolvedCredential(secret.value, secret.version, fingerprint(secret.value), valid_until)

    def _store(self, key: tuple, resolved: ResolvedCredential) -> None:
        self._cache[key] = (resolved, resolved.expires_at)
        self._cache.move_to_end(key)
        while len(self._cache) > _MAX_CACHE_ENTRIES:
            self._cache.popitem(last=False)
        if len(self._last_fingerprint) > _MAX_CACHE_ENTRIES * 4:
            self._last_fingerprint.clear()
        self._last_fingerprint[key] = resolved.fingerprint

    def _health(self, secret: Secret, now: float) -> dict[str, Any]:
        health: dict[str, Any] = {}
        if secret.created_at is not None:
            health["ageDays"] = int((now - secret.created_at) // 86400)
            if health["ageDays"] > self._max_age_days:
                health["warning"] = "key_age"
        if secret.expires_at is not None:
            health["expiresInSeconds"] = int(secret.expires_at - now)
            lifetime = secret.expires_at - (secret.created_at or now)
            if lifetime > 86400 and secret.expires_at - now < 7 * 86400:
                health["warning"] = "expiring"
        return health

    async def _record(self, event: dict[str, Any]) -> None:
        if self._audit is None:
            return
        event = {**event, "at": datetime.datetime.fromtimestamp(self._clock(), datetime.UTC).isoformat()}
        try:
            result = self._audit(event)
            if inspect.isawaitable(result):
                await result
        except Exception:
            # Audit is required once configured: no record, no credential.
            raise CredentialError("credential_unavailable") from None


def model_credential_resolver(bound_owner: Mapping[str, str], resolver: CredentialResolver):
    """The model runtime's `resolve_credential`, limited to the employee the profile is bound
    to. `file:` references carry no owner, so this check is what protects them."""
    owner = {"customerId": bound_owner["customerId"], "employeeId": bound_owner["employeeId"]}

    async def resolve(caller: Mapping[str, str], reference: str, purpose: str) -> str:
        _owned(caller.get("customerId"), caller.get("employeeId"), owner)
        return await resolver.resolve(owner, reference, purpose)

    return resolve


def bearer_credential(resolver: CredentialResolver, owner: Mapping[str, str], reference: str):
    """An MCP client credential provider: resolves the bearer token before each connection."""

    async def bearer() -> str:
        try:
            return await resolver.resolve(owner, reference, "mcp")
        except CredentialError:
            raise MCPClientError("authentication_required", "auth_required") from None

    return bearer


def _jsonl_audit(path: str) -> AuditSink:
    def write(event: dict[str, Any]) -> None:
        fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            os.write(fd, (json.dumps(event, sort_keys=True) + "\n").encode())
        finally:
            os.close(fd)

    return write


_CONFIG_KEYS = {"version", "ttlSeconds", "maxAgeDays", "vault", "keychain", "gcp", "auditFile"}


def credential_resolver_from_config(path: str) -> CredentialResolver:
    """Build a resolver from an operator's private JSON configuration (see docs/credentials.md)."""
    try:
        config = json.loads(_read_private_text(path))
        if not isinstance(config, dict) or set(config) - _CONFIG_KEYS or config.get("version") != "0.1.0":
            raise ValueError()
        ttl = config.get("ttlSeconds", 60)
        max_age = config.get("maxAgeDays", 90)
        if type(ttl) is not int or not 1 <= ttl <= 3600 or type(max_age) is not int or not 1 <= max_age <= 3650:
            raise ValueError()
        adapters: dict[str, Adapter] = {"file": FileAdapter()}
        if "vault" in config:
            vault = config["vault"]
            if not isinstance(vault, dict) or set(vault) - {"address", "mount", "tokenRef"}:
                raise ValueError()
            adapters["vault"] = VaultAdapter(vault["address"], vault["tokenRef"], mount=vault.get("mount", "secret"))
        for name, adapter in (("keychain", KeychainAdapter), ("gcp", GcpIdentityAdapter)):
            section = config.get(name, {"enabled": False})
            if not isinstance(section, dict) or set(section) != {"enabled"} or type(section["enabled"]) is not bool:
                raise ValueError()
            if section["enabled"]:
                adapters[name] = adapter()
        audit = config.get("auditFile")
        if audit is not None and (not isinstance(audit, str) or not audit.startswith("/")):
            raise ValueError()
        return CredentialResolver(adapters, ttl_seconds=ttl, max_age_days=max_age,
                                  audit=_jsonl_audit(audit) if audit else None)
    except Exception:
        raise CredentialError("invalid_configuration") from None
