"""The front door for both entry points (#821).

A request must come from an allowed host and site and carry one bearer token that names an
enrolled person. The rules match the TypeScript servers (`sdk/docs/http-access.md`). Being
signed in is not permission: the service checks the task for every operation.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import re
import time
from collections.abc import Awaitable, Callable, Mapping
from typing import Any, Protocol
from urllib.parse import urlsplit

import httpx
import jwt
from starlette.responses import JSONResponse

from .conversations import Caller

SCOPE = "employee:converse"
_METADATA_PATH = "/.well-known/oauth-protected-resource"
_SUBJECT = re.compile(r"[a-z][a-z0-9._:-]{0,127}")
_BEARER = re.compile(rb"Bearer ([\x21-\x7e]{32,8192})")
# Only public-key signatures: with a shared secret, anyone who can check a token can make one.
_ALGORITHMS = ("RS256", "PS256", "ES256", "EdDSA")
_KEYS_SECONDS = 3600
_REFRESH_SECONDS = 60
_MAX_KEYS_BYTES = 262_144


class ServiceConfigurationError(ValueError):
    pass


class TokenVerifier(Protocol):
    challenge: str

    async def verify(self, token: str) -> Caller | None: ...


def _people(people: Mapping[str, str], subjects) -> dict[str, str]:
    if not people or not all(_SUBJECT.fullmatch(subject) for subject in subjects):
        raise ServiceConfigurationError("Enroll at least one person with a valid subject ID")
    return dict(people)


class LocalTokens:
    """One private token per person, for a service on the operator's own machine. References are
    read for every request, so replacing or deleting one takes effect at once."""

    challenge = "Bearer"

    def __init__(self, people: Mapping[str, str], resolve: Callable[[str], Awaitable[str]]):
        self._people, self._resolve = _people(people, people), resolve

    async def verify(self, token: str) -> Caller | None:
        def digest(value: str) -> bytes:
            return hashlib.sha256(value.encode()).digest()

        given, found = digest(token), None
        for subject, reference in self._people.items():
            try:
                expected = await self._resolve(reference)
            except Exception:  # One unreadable token must not lock out everyone else.
                continue
            if len(expected) >= 32 and hmac.compare_digest(given, digest(expected)):
                found = Caller(subject)
        return found


def _https(url: str) -> str:
    parts = urlsplit(url)
    plain = parts.scheme == "https" and parts.hostname and "@" not in parts.netloc
    if not plain or parts.query or parts.fragment:
        raise ServiceConfigurationError("Identity addresses must be plain HTTPS URLs")
    return url


class OAuthTokens:
    """Access tokens from the operator's identity provider. A token must be signed by it, made
    for exactly this service, unexpired, and belong to someone enrolled here."""

    def __init__(
        self,
        *,
        issuer: str,
        resource: str,
        jwks_url: str,
        people: Mapping[str, str],
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self._issuer, self._resource, self._jwks_url = _https(issuer), _https(resource), _https(jwks_url)
        self._people = _people(people, people.values())
        self._transport, self._clock = transport, time.monotonic
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched = float("-inf")
        self._refresh = asyncio.Lock()
        target = urlsplit(resource)
        self.metadata_paths = {_METADATA_PATH, _METADATA_PATH + target.path.rstrip("/")}
        self.metadata = {
            "resource": resource,
            "authorization_servers": [issuer],
            "scopes_supported": [SCOPE],
            "bearer_methods_supported": ["header"],
        }
        where = f"https://{target.netloc}{_METADATA_PATH}{target.path.rstrip('/')}"
        self.challenge = f'Bearer resource_metadata="{where}", scope="{SCOPE}"'

    async def verify(self, token: str) -> Caller | None:
        try:
            key = await self._key(jwt.get_unverified_header(token).get("kid"))
            claims = jwt.decode(
                token,
                key.key,
                algorithms=[key.algorithm_name],
                issuer=self._issuer,
                audience=self._resource,
                options={"require": ["exp", "iss", "aud", "sub"], "strict_aud": True},
            )
        except (jwt.PyJWTError, httpx.HTTPError, KeyError, ValueError, TypeError):
            return None
        subject = self._people.get(claims["sub"])
        if subject is None or SCOPE not in str(claims.get("scope", "")).split():
            return None
        return Caller(subject)

    async def _key(self, kid: Any) -> jwt.PyJWK:
        async with self._refresh:
            age = self._clock() - self._fetched
            # An unknown key may be a new one, but asking is limited so that made-up names
            # cannot be used to flood the identity provider.
            if age > _KEYS_SECONDS or (kid not in self._keys and age > _REFRESH_SECONDS):
                self._keys, self._fetched = await self._fetch(), self._clock()
            return self._keys[kid]

    async def _fetch(self) -> dict[str, jwt.PyJWK]:
        async with httpx.AsyncClient(
            transport=self._transport, timeout=5, follow_redirects=False, trust_env=False
        ) as client:
            response = await client.get(self._jwks_url)
        if response.status_code != 200 or len(response.content) > _MAX_KEYS_BYTES:
            raise ValueError("signing keys unavailable")
        keys = jwt.PyJWKSet.from_dict(response.json()).keys
        return {key.key_id: key for key in keys if key.key_id and key.algorithm_name in _ALGORITHMS}


class AccessMiddleware:
    """Checks every request, then hands the person to the application as `state.caller`."""

    def __init__(
        self,
        app: Any,
        *,
        verifier: TokenVerifier,
        audit: Callable[[dict[str, Any]], Awaitable[None]],
        allowed_hosts: list[str],
        allowed_origins: tuple[str, ...] | list[str] = (),
    ):
        if not allowed_hosts or any("*" in item for item in [*allowed_hosts, *allowed_origins]):
            raise ServiceConfigurationError("List each allowed host and origin exactly")
        self.app, self.verifier, self.audit = app, verifier, audit
        self._hosts = {item.lower().encode() for item in allowed_hosts}
        self._origins = {item.encode() for item in allowed_origins}

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] == "lifespan":
            return await self.app(scope, receive, send)
        if scope["type"] != "http":
            return None  # No WebSocket is offered; the server closes the connection.
        if not self._from_allowed_place(scope):
            return await self._refuse(403, "forbidden_origin", scope, receive, send)
        if scope["path"] in getattr(self.verifier, "metadata_paths", ()):
            return await JSONResponse(self.verifier.metadata)(scope, receive, send)
        given = [_BEARER.fullmatch(value) for value in self._values(scope, b"authorization")]
        caller = None
        if len(given) == 1 and given[0]:
            caller = await self.verifier.verify(given[0][1].decode("ascii"))
        if caller is None:
            return await self._refuse(401, "unauthenticated", scope, receive, send)
        scope.setdefault("state", {})["caller"] = caller

        async def private(message: dict) -> None:
            """Keep conversations out of browser and proxy caches."""
            if message["type"] == "http.response.start":
                kept = [item for item in message.get("headers", ()) if item[0].lower() != b"cache-control"]
                message = {**message, "headers": [*kept, (b"cache-control", b"no-store")]}
            await send(message)

        return await self.app(scope, receive, private)

    @staticmethod
    def _values(scope: dict, name: bytes) -> list[bytes]:
        return [value for key, value in scope["headers"] if key.lower() == name]

    def _from_allowed_place(self, scope: dict) -> bool:
        """Browsers send Origin, so this stops another website from using a person's service."""
        hosts, origins = self._values(scope, b"host"), self._values(scope, b"origin")
        return (
            len(hosts) == 1
            and hosts[0].lower() in self._hosts
            and len(origins) <= 1
            and all(origin in self._origins for origin in origins)
        )

    async def _refuse(self, status: int, code: str, scope: dict, receive: Any, send: Any) -> None:
        event = {
            "kind": "employee-access",
            "decision": "deny",
            "operation": "connect",
            "subjectId": None,
            "taskId": None,
            "turnId": None,
            "code": code,
        }
        try:
            await self.audit(event)
        except Exception:
            status, code = 503, "unavailable"
        headers = {"WWW-Authenticate": self.verifier.challenge} if status == 401 else None
        await JSONResponse({"error": code}, status, headers)(scope, receive, send)
