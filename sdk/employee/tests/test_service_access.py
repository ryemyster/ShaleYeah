"""The front door: every request names an enrolled person, or it is refused and recorded."""

import json
import time

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Route

from shaleyeah_employee.service.access import (
    AccessMiddleware,
    LocalTokens,
    OAuthTokens,
    ServiceConfigurationError,
)

TOKEN, OTHER = "local-token-for-jane-0123456789abcdef", "local-token-for-omar-0123456789abcdef"
ISSUER, RESOURCE = "https://id.example/", "https://geologist.example/mcp"


def application(verifier, audit, **options):
    async def whoami(request):
        return JSONResponse({"subjectId": request.state.caller.subject_id})

    async def record(event):
        audit.append(event)

    return AccessMiddleware(
        Starlette(routes=[Route("/whoami", whoami, methods=["GET", "POST"])]),
        verifier=verifier,
        audit=options.pop("record", record),
        allowed_hosts=["service.example"],
        **options,
    )


async def call(app, headers=None, path="/whoami", **options):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://service.example") as client:
        return await client.get(path, headers=headers, **options)


def local(tokens=None):
    values = tokens or {"file:/jane": TOKEN, "file:/omar": OTHER}

    async def resolve(reference):
        return values[reference]

    people = {"geologist.jane": "file:/jane", "geologist.omar": "file:/omar"}
    return LocalTokens(people, resolve), values


def bearer(token):
    return {"authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_a_local_token_names_its_person_and_can_be_changed_without_a_restart():
    verifier, values = local()
    app = application(verifier, [])
    answer = await call(app, bearer(TOKEN))
    assert answer.json() == {"subjectId": "geologist.jane"}
    assert answer.headers["cache-control"] == "no-store"
    assert (await call(app, bearer(OTHER))).json() == {"subjectId": "geologist.omar"}
    values["file:/jane"] = "a-new-token-for-jane-0123456789abcdef"
    assert (await call(app, bearer(TOKEN))).status_code == 401
    assert (await call(app, bearer(values["file:/jane"]))).status_code == 200


@pytest.mark.asyncio
async def test_a_request_without_one_valid_token_is_refused_and_recorded():
    audit = []
    app = application(local()[0], audit)
    refused = [
        {},
        bearer("wrong-token-0123456789abcdefghijkl"),
        bearer(""),
        {"authorization": f"Basic {TOKEN}"},
        [("authorization", f"Bearer {TOKEN}"), ("authorization", f"Bearer {OTHER}")],
    ]
    for headers in refused:
        response = await call(app, headers)
        assert response.status_code == 401 and response.headers["www-authenticate"].startswith("Bearer")
    assert (await call(app, params={"access_token": TOKEN})).status_code == 401
    assert len(audit) == len(refused) + 1
    assert all(item["decision"] == "deny" and item["code"] == "unauthenticated" for item in audit)
    assert TOKEN not in json.dumps(audit) and "wrong-token" not in json.dumps(audit)


@pytest.mark.asyncio
async def test_a_request_from_another_host_or_site_is_refused_before_the_token_is_read():
    audit = []

    class Untouched:
        challenge = "Bearer"

        async def verify(self, token):
            raise AssertionError("the token must not be read")

    app = application(Untouched(), audit, allowed_origins=["https://ui.example"])
    good = bearer(TOKEN)
    for headers in (
        {**good, "host": "attacker.example"},
        {**good, "host": "service.example:9999"},
        {**good, "origin": "https://attacker.example"},
        [*good.items(), ("host", "service.example"), ("host", "attacker.example")],
        [*good.items(), ("origin", "https://ui.example"), ("origin", "https://attacker.example")],
    ):
        assert (await call(app, headers)).status_code == 403
    assert {item["code"] for item in audit} == {"forbidden_origin"}
    allowed = application(local()[0], [], allowed_origins=["https://ui.example"])
    assert (await call(allowed, {**good, "origin": "https://ui.example"})).status_code == 200


@pytest.mark.asyncio
async def test_a_refusal_that_cannot_be_recorded_is_reported_as_an_outage():
    async def broken(event):
        raise OSError("disk full")

    app = application(local()[0], [], record=broken)
    response = await call(app)
    assert response.status_code == 503 and "disk" not in response.text


class Issuer:
    """An identity provider with one signing key at a time."""

    def __init__(self):
        self.fetches, self.down = 0, False
        self.rotate("key-1")

    def rotate(self, kid):
        self.kid, self.key = kid, rsa.generate_private_key(public_exponent=65537, key_size=2048)

    async def respond(self, request):
        assert str(request.url) == "https://id.example/jwks.json"
        self.fetches += 1
        if self.down:
            return httpx.Response(302, headers={"location": "https://attacker.example/jwks"})
        public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.key.public_key()))
        return httpx.Response(200, json={"keys": [{**public, "kid": self.kid, "alg": "RS256"}]})

    def token(self, headers=None, key=None, algorithm="RS256", **changes):
        now = int(time.time())
        claims = {
            "iss": ISSUER, "aud": RESOURCE, "sub": "auth0|jane", "scope": "openid employee:converse",
            "iat": now, "exp": now + 300, **changes,
        }
        claims = {name: value for name, value in claims.items() if value is not None}
        key = None if algorithm == "none" else key or self.key
        return jwt.encode(claims, key, algorithm, headers={"kid": self.kid, **(headers or {})})


def oauth(issuer, clock=time.monotonic):
    verifier = OAuthTokens(
        issuer=ISSUER,
        resource=RESOURCE,
        jwks_url="https://id.example/jwks.json",
        people={"auth0|jane": "geologist.jane"},
        transport=httpx.MockTransport(issuer.respond),
    )
    verifier._clock = clock
    return verifier


@pytest.mark.asyncio
async def test_an_oauth_token_must_be_for_this_service_and_an_enrolled_person():
    issuer = Issuer()
    app = application(oauth(issuer), [])
    assert (await call(app, bearer(issuer.token()))).json() == {"subjectId": "geologist.jane"}
    past = int(time.time()) - 600
    elliptic = ec.generate_private_key(ec.SECP256R1())
    refused = {
        "another service": issuer.token(aud="https://other.example/mcp"),
        "several services": issuer.token(aud=[RESOURCE, "https://other.example/mcp"]),
        "another issuer": issuer.token(iss="https://attacker.example/"),
        "expired": issuer.token(exp=past),
        "no expiry": issuer.token(exp=None),
        "not yet valid": issuer.token(nbf=int(time.time()) + 600),
        "not enrolled": issuer.token(sub="auth0|stranger"),
        "without the scope": issuer.token(scope="openid"),
        "another key": issuer.token(key=rsa.generate_private_key(public_exponent=65537, key_size=2048)),
        "another algorithm": issuer.token(key=elliptic, algorithm="ES256"),
        "a shared secret": issuer.token(key="k" * 64, algorithm="HS256"),
        "no signature": issuer.token(algorithm="none"),
        "not a token": "abc.def.ghi-0123456789-0123456789-012",
    }
    for reason, token in refused.items():
        assert (await call(app, bearer(token))).status_code == 401, reason


@pytest.mark.asyncio
async def test_signing_keys_are_cached_rotated_and_never_fetched_from_elsewhere():
    issuer, now = Issuer(), [1000.0]
    app = application(oauth(issuer, clock=lambda: now[0]), [])
    for _ in range(3):
        assert (await call(app, bearer(issuer.token()))).status_code == 200
    assert issuer.fetches == 1
    for _ in range(3):
        await call(app, bearer(issuer.token(headers={"kid": "unknown"})))
    assert issuer.fetches == 1, "made-up key names must not cause a request each"
    issuer.rotate("key-2")
    now[0] += 61
    assert (await call(app, bearer(issuer.token()))).status_code == 200
    assert issuer.fetches == 2
    issuer.down, now[0] = True, now[0] + 3601
    assert (await call(app, bearer(issuer.token()))).status_code == 401, "a redirect is not followed"


@pytest.mark.asyncio
async def test_a_chat_client_can_discover_where_to_sign_in():
    app = application(oauth(Issuer()), [])
    denied = await call(app)
    where = "https://geologist.example/.well-known/oauth-protected-resource/mcp"
    assert f'resource_metadata="{where}"' in denied.headers["www-authenticate"]
    for path in ("/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"):
        found = await call(app, path=path)
        assert found.json() == {
            "resource": RESOURCE,
            "authorization_servers": [ISSUER],
            "scopes_supported": ["employee:converse"],
            "bearer_methods_supported": ["header"],
        }
    assert (await call(application(local()[0], []), path=path)).status_code == 401


def test_unsafe_identity_settings_stop_startup():
    async def resolve(reference):
        return TOKEN

    for people in ({}, {"Not An Id": "file:/x"}):
        with pytest.raises(ServiceConfigurationError):
            LocalTokens(people, resolve)
    good = {
        "issuer": ISSUER, "resource": RESOURCE, "jwks_url": "https://id.example/jwks.json",
        "people": {"auth0|jane": "geologist.jane"},
    }
    for change in (
        {"issuer": "http://id.example/"},
        {"resource": "https://geologist.example/mcp?x=1"},
        {"jwks_url": "http://id.example/jwks.json"},
        {"jwks_url": "https://user:pw@id.example/jwks.json"},
        {"people": {}},
    ):
        with pytest.raises(ServiceConfigurationError):
            OAuthTokens(**{**good, **change})
