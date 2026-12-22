"""Every provider family behaves the same to an employee, on offline transports (#816)."""

import asyncio
import datetime
import ipaddress
import json
import re
import ssl
from pathlib import Path
from secrets import token_urlsafe

import httpx
import httpx2
import pytest
from google.adk.models.llm_request import LlmRequest
from google.genai import types
from test_model_profiles import PARITY, profile

import shaleyeah_employee
from shaleyeah_employee.models import ConfiguredModel, ModelProviderError, native_adapter

CASES = {
    "gemini": "direct Gemini",
    "anthropic": "direct Anthropic",
    "vertex-gemini": "Gemini on Vertex AI",
    "vertex-anthropic": "Claude on Vertex AI, global",
    "bedrock-anthropic": "Claude on Bedrock",
    "foundry-anthropic": "Claude on Azure",
    "openai-compatible": "internal gateway",
}
URLS = {
    "gemini": "https://generativelanguage.googleapis.com/v1beta/models/fixture-model-001:generateContent",
    "anthropic": "https://api.anthropic.com/v1/messages",
    "vertex-gemini": "https://us-central1-aiplatform.googleapis.com/v1/projects/operator-project/locations/us-central1/publishers/google/models/fixture-model-001:generateContent",
    "vertex-anthropic": "https://aiplatform.googleapis.com/v1/projects/operator-project/locations/global/publishers/anthropic/models/fixture-model-001:rawPredict",
    "bedrock-anthropic": "https://bedrock-runtime.us-east-1.amazonaws.com/model/fixture-model-001/invoke",
    "foundry-anthropic": "https://operator-resource.services.ai.azure.com/anthropic/v1/messages",
    "openai-compatible": "https://models.internal.example/v1/chat/completions",
}
KEY_HEADER = {"gemini": "x-goog-api-key", "anthropic": "x-api-key"}
AMBIENT = [
    "GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY",
    "AWS_BEARER_TOKEN_BEDROCK", "ANTHROPIC_FOUNDRY_API_KEY",
]


def named(name, **changes):
    case = next(item for item in PARITY["accepted"] if item["name"] == name)
    return profile(case, **changes)


def family(provider, **changes):
    return named(CASES[provider], **changes)


def package(provider):
    return httpx if provider in {"gemini", "vertex-gemini", "openai-compatible"} else httpx2


def gemini_like(provider):
    return provider.endswith("gemini")


def answer(provider, *, text=None, tool=None):
    """A vendor-shaped reply with either text or one tool call."""
    if gemini_like(provider):
        part = {"text": text} if text else {"functionCall": {"name": tool[0], "args": tool[1]}}
        return {"candidates": [{"content": {"role": "model", "parts": [part]}, "finishReason": "STOP"}], "modelVersion": "served-001"}
    if provider == "openai-compatible":
        message = {"role": "assistant", "content": text}
        if tool:
            message["tool_calls"] = [{"id": "call-1", "type": "function", "function": {"name": tool[0], "arguments": json.dumps(tool[1])}}]
        return {"id": "fixture", "model": "served-001", "choices": [{"index": 0, "message": message, "finish_reason": "stop"}], "usage": {"prompt_tokens": 12, "completion_tokens": 3, "total_tokens": 15}}
    block = {"type": "text", "text": text} if text else {"type": "tool_use", "id": "call-1", "name": tool[0], "input": tool[1]}
    return {"id": "fixture", "type": "message", "role": "assistant", "model": "served-001", "content": [block], "stop_reason": "tool_use" if tool else "end_turn", "usage": {"input_tokens": 12, "output_tokens": 3}}


def request(text="Assess the fixture", *, tools=True):
    config = types.GenerateContentConfig(system_instruction="Keep units and uncertainty")
    if tools:
        config.tools = [types.Tool(function_declarations=[types.FunctionDeclaration(
            name="assess_quality", description="Assess one source",
            parameters=types.Schema(type="OBJECT", properties={"path": types.Schema(type="STRING")}, required=["path"]),
        )])]
    return LlmRequest(contents=[types.Content(role="user", parts=[types.Part(text=text)])], config=config)


def model(value, respond, key="fixture-credential-value"):
    async def resolve(*_arguments):
        return key

    return ConfiguredModel(value, resolve_credential=resolve, adapter_factory=lambda settings, secret: native_adapter(
        settings, secret, transport=package(settings["provider"]).MockTransport(respond)))


async def run(configured, value=None):
    return [item async for item in configured.generate_content_async(value or request())]


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", CASES)
async def test_each_family_calls_only_its_endpoint_with_the_resolved_credential(provider, monkeypatch):
    for name in AMBIENT:
        monkeypatch.setenv(name, "ambient-key-must-never-be-used")
    key, calls = token_urlsafe(32), []

    async def respond(value):
        calls.append(value)
        return package(provider).Response(200, json=answer(provider, tool=("assess_quality", {"path": "a.las"})))

    result = (await run(model(family(provider), respond, key)))[-1]
    assert len(calls) == 1 and str(calls[0].url) == URLS[provider]
    header = KEY_HEADER.get(provider) or ("x-api-key" if "x-api-key" in calls[0].headers else "authorization")
    assert calls[0].headers[header] in {key, f"Bearer {key}"}
    assert "ambient-key" not in str(calls[0].headers) and "ambient-key" not in calls[0].content.decode()
    call = result.content.parts[0].function_call
    assert (call.name, call.args) == ("assess_quality", {"path": "a.las"})
    binding = result.custom_metadata["modelBinding"]
    assert (binding["provider"], binding["model"], binding["reportedModelRevision"]) == (provider, "fixture-model-001", "served-001")
    assert binding["residency"] == family(provider)["residency"], "the audit trail shows where inference ran"
    assert key not in result.model_dump_json() and "credentialRef" not in binding and "trust" not in binding


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", CASES)
async def test_token_counts_cover_the_exact_request_or_use_a_documented_upper_bound(provider):
    counted, generated = [], []

    async def respond(value):
        is_count = "count" in str(value.url).lower()
        (counted if is_count else generated).append(json.loads(value.content))
        payload = {"totalTokens": 123, "input_tokens": 123} if is_count else answer(provider, text="Done")
        return package(provider).Response(200, json=payload)

    configured = model(family(provider), respond)
    receipt = await configured.count_tokens(request())
    assert generated == [], "counting must never dispatch the generation request"
    await run(configured)
    if provider in {"openai-compatible", "bedrock-anthropic"}:
        assert counted == [] and receipt["qualification"] == "conservative-bound"
        assert receipt["tokens"] >= len(json.dumps(generated[0], ensure_ascii=False, separators=(",", ":")).encode())
        return
    assert receipt["tokens"] == 123 and receipt["qualification"] == "provider-count"
    seen = counted[0].get("generateContentRequest", counted[0])
    shared = ["contents", "systemInstruction", "tools"] if gemini_like(provider) else ["messages", "system", "tools"]
    assert all(seen[name] == generated[0][name] for name in shared)


@pytest.mark.asyncio
async def test_openai_compatible_conversation_keeps_tool_calls_paired_with_their_results():
    bodies = []

    async def respond(value):
        bodies.append(json.loads(value.content))
        return httpx.Response(200, json=answer("openai-compatible", text="Two sources assessed"))

    value = request()
    value.contents += [
        types.Content(role="model", parts=[
            types.Part(text="Checking"),
            types.Part(function_call=types.FunctionCall(name="assess_quality", args={"path": "a.las"})),
            types.Part(function_call=types.FunctionCall(id="call-b", name="assess_quality", args={"path": "b.las"})),
        ]),
        types.Content(role="user", parts=[
            types.Part(function_response=types.FunctionResponse(name="assess_quality", response={"ok": 1})),
            types.Part(function_response=types.FunctionResponse(id="call-b", name="assess_quality", response={"ok": 2})),
        ]),
    ]
    result = await run(model(family("openai-compatible"), respond), value)
    assert result[-1].content.parts[0].text == "Two sources assessed"
    assert result[-1].usage_metadata.prompt_token_count == 12
    system, user, assistant, first, second = bodies[0]["messages"]
    assert system == {"role": "system", "content": "Keep units and uncertainty"} and user["role"] == "user"
    ids = [call["id"] for call in assistant["tool_calls"]]
    assert [first["tool_call_id"], second["tool_call_id"]] == ids and ids[1] == "call-b" and len(set(ids)) == 2
    assert json.loads(second["content"]) == {"ok": 2}
    assert bodies[0]["max_tokens"] == 512 and bodies[0]["tools"][0]["function"]["parameters"]["required"] == ["path"]


@pytest.mark.asyncio
async def test_openai_compatible_structured_output_api_version_and_token_field():
    seen = []

    async def respond(value):
        seen.append(value)
        return httpx.Response(200, json=answer("openai-compatible", text='{"score": 1}'))

    value = request(tools=False)
    value.config.response_json_schema = {"type": "object", "properties": {"score": {"type": "number"}}, "required": ["score"]}
    settings = named("dated API version")
    settings["deployment"]["maxTokensField"] = "max_completion_tokens"
    await run(model(settings, respond), value)
    body = json.loads(seen[0].content)
    assert seen[0].url.params["api-version"] == "2025-04-01-preview"
    assert body["response_format"]["json_schema"]["schema"] == value.config.response_json_schema
    assert body["max_completion_tokens"] == 512 and "max_tokens" not in body


@pytest.mark.asyncio
async def test_a_local_server_runs_without_any_credential():
    seen = []

    async def respond(value):
        seen.append(value)
        return httpx.Response(200, json=answer("openai-compatible", text="Local"))

    async def forbidden(*_arguments):
        raise AssertionError("a profile without a credential must not resolve one")

    configured = ConfiguredModel(named("local server without a key"), resolve_credential=forbidden,
        adapter_factory=lambda settings, key: native_adapter(settings, key, transport=httpx.MockTransport(respond)))
    assert (await configured.count_tokens(request()))["tokens"] > 0
    assert (await run(configured))[-1].content.parts[0].text == "Local"
    assert "authorization" not in seen[0].headers


@pytest.mark.asyncio
@pytest.mark.parametrize("statuses, calls", [([503, 200], 2), ([429, 429], 2), ([401], 1), ([302], 1), ([400], 1)])
async def test_openai_compatible_retries_only_transient_errors_and_reports_unavailable(statuses, calls, caplog):
    seen = []

    async def respond(_value):
        status = statuses[len(seen)]
        seen.append(status)
        if status == 200:
            return httpx.Response(200, json=answer("openai-compatible", text="Recovered"))
        return httpx.Response(status, json={"error": {"message": "private vendor detail"}}, headers={"location": "https://elsewhere.example"})

    configured = model(family("openai-compatible"), respond)
    if statuses[-1] == 200:
        assert (await run(configured))[-1].content.parts[0].text == "Recovered"
    else:
        with pytest.raises(ModelProviderError) as error:
            await run(configured)
        assert error.value.code == "model_unavailable"
        assert "private vendor detail" not in str(error.value) + caplog.text
    assert len(seen) == calls


@pytest.mark.asyncio
@pytest.mark.parametrize("change", ["not-json-arguments", "no-choices", "list-arguments", "refusal"])
async def test_malformed_or_refused_openai_compatible_replies_fail_instead_of_inventing_a_result(change):
    async def respond(_value):
        reply = answer("openai-compatible", tool=("assess_quality", {"path": "a.las"}))
        function = reply["choices"][0]["message"]["tool_calls"][0]["function"]
        if change == "no-choices":
            reply["choices"] = []
        elif change == "refusal":
            reply["choices"][0]["message"] = {"role": "assistant", "content": None, "refusal": "No"}
        else:
            function["arguments"] = "{broken" if change == "not-json-arguments" else "[1]"
        return httpx.Response(200, json=reply)

    with pytest.raises(ModelProviderError):
        await run(model(family("openai-compatible"), respond))


def authority(directory):
    """A private CA with one server and one client certificate, as an internal gateway uses."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID

    now = datetime.datetime.now(datetime.UTC)
    ca_key = ec.generate_private_key(ec.SECP256R1())
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Fixture CA")])

    def issue(name, key, *, is_ca=False):
        subject = ca_name if is_ca else x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
        builder = (
            x509.CertificateBuilder().subject_name(subject).issuer_name(ca_name).public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(minutes=5)).not_valid_after(now + datetime.timedelta(hours=1))
            .add_extension(x509.BasicConstraints(ca=is_ca, path_length=None), critical=True)
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
        )
        if is_ca:
            builder = builder.add_extension(x509.KeyUsage(
                digital_signature=True, key_cert_sign=True, crl_sign=True, content_commitment=False,
                key_encipherment=False, data_encipherment=False, key_agreement=False, encipher_only=False, decipher_only=False), critical=True)
        return builder.sign(ca_key, hashes.SHA256())

    def write(name, data):
        path = Path(directory) / name
        path.write_bytes(data)
        path.chmod(0o600)
        return str(path)

    files = {"ca": write("ca.pem", issue("ca", ca_key, is_ca=True).public_bytes(serialization.Encoding.PEM))}
    for name in ("server", "client"):
        key = ec.generate_private_key(ec.SECP256R1())
        files[name] = write(f"{name}.pem", issue(name, key).public_bytes(serialization.Encoding.PEM))
        files[f"{name}-key"] = write(f"{name}-key.pem", key.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    return files


@pytest.mark.asyncio
async def test_an_internal_gateway_needs_the_configured_private_ca_and_client_certificate(tmp_path):
    files = authority(tmp_path)
    context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH, cafile=files["ca"])
    context.load_cert_chain(files["server"], files["server-key"])
    context.verify_mode = ssl.CERT_REQUIRED
    served = []

    async def handle(reader, writer):
        try:
            head = (await reader.readuntil(b"\r\n\r\n")).decode()
            await reader.readexactly(int(re.search(r"content-length: (\d+)", head, re.IGNORECASE)[1]))
            served.append(head)
            body = json.dumps(answer("openai-compatible", text="Internal")).encode()
            writer.write(b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\nconnection: close\r\ncontent-length: %d\r\n\r\n" % len(body) + body)
            await writer.drain()
        except (asyncio.IncompleteReadError, ConnectionError, ssl.SSLError):
            pass
        finally:
            writer.close()

    server = await asyncio.start_server(handle, "127.0.0.1", 0, ssl=context)
    try:
        port = server.sockets[0].getsockname()[1]

        async def attempt(**trust):
            settings = named("internal gateway", endpoint=f"https://127.0.0.1:{port}/v1", trust={
                "network": "loopback", "caFile": None, "clientCertificateFile": None, "clientKeyFile": None, **trust})
            settings["limits"]["maxAttempts"] = 1

            async def resolve(*_arguments):
                return "fixture-credential-value"

            return await run(ConfiguredModel(settings, resolve_credential=resolve))

        trusted = {"caFile": files["ca"], "clientCertificateFile": files["client"], "clientKeyFile": files["client-key"]}
        assert (await attempt(**trusted))[-1].content.parts[0].text == "Internal"
        for incomplete in ({}, {"caFile": files["ca"]}):
            with pytest.raises(ModelProviderError):
                await attempt(**incomplete)
        Path(files["client-key"]).chmod(0o644)
        with pytest.raises(ModelProviderError):
            await attempt(**trusted)
        assert len(served) == 1, "no request is sent before trust is established"
    finally:
        server.close()


def test_no_private_framework_interfaces_are_used():
    package_root = Path(shaleyeah_employee.__file__).parent
    source = "\n".join(path.read_text() for path in package_root.glob("model*.py"))
    for private in (r"\._build_anthropic", "_anthropic_client", r"genai import _common", r"\._preprocess_request", r"\._maybe_append", r"native\._"):
        assert not re.search(private, source), private
