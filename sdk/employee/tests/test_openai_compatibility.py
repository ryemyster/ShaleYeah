"""Check our OpenAI-compatible adapter against the official client, not only our own stand-ins.

The `openai` package is a test dependency only. Its published types say what a valid request
and reply look like. Set OPENAI_COMPATIBLE_CONFIG to a private models.json to also run the
adapter against a real server; that is opt-in and may cost money.
"""

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import get_type_hints

import httpx
import pytest
from google.genai import types
from openai.types.chat import ChatCompletion
from openai.types.chat.completion_create_params import CompletionCreateParamsNonStreaming
from pydantic import TypeAdapter
from test_model_adapters import family, model, request, run
from test_model_conformance import NOW, behaves

from shaleyeah_employee.model_conformance import run_conformance
from shaleyeah_employee.model_profiles import ModelProviderError
from shaleyeah_employee.model_qualification import read_private_config
from shaleyeah_employee.models import ConfiguredModel

KIT = Path(__file__).resolve().parents[3] / "docs/model-trial"
SCHEMA = {"type": "object", "properties": {"score": {"type": "number"}}, "required": ["score"]}


def official_reply(**message):
    """A complete reply as the official client defines it, with the fields we do not use."""
    return {
        "id": "chatcmpl-1", "object": "chat.completion", "created": 1_790_000_000,
        "model": "fixture-model-001-2026-10-01", "service_tier": "default", "system_fingerprint": "fp_1",
        "choices": [{"index": 0, "finish_reason": "stop", "logprobs": None, "message": {
            "role": "assistant", "content": None, "refusal": None, "annotations": [], **message}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15,
                  "prompt_tokens_details": {"cached_tokens": 0}},
    }


@pytest.mark.asyncio
async def test_our_requests_and_replies_match_the_official_client_types():
    bodies = []
    call = {"id": "call_1", "type": "function", "function": {"name": "assess_quality", "arguments": '{"path":"a.las"}'}}
    replies = [official_reply(tool_calls=[call]), official_reply(content='{"score": 1}')]
    for reply in replies:
        assert ChatCompletion.model_validate(reply)

    async def respond(value):
        bodies.append(json.loads(value.content))
        return httpx.Response(200, json=replies[len(bodies) - 1])

    conversation = request()
    conversation.contents += [
        types.Content(role="model", parts=[types.Part(function_call=types.FunctionCall(id="call_0", name="assess_quality", args={"path": "b.las"}))]),
        types.Content(role="user", parts=[types.Part(function_response=types.FunctionResponse(id="call_0", name="assess_quality", response={"ok": 1}))]),
    ]
    structured = request(tools=False)
    structured.config.response_json_schema = SCHEMA
    configured = model(family("openai-compatible"), respond)
    first, second = await run(configured, conversation), await run(configured, structured)
    assert first[-1].content.parts[0].function_call.args == {"path": "a.las"}
    assert json.loads(second[-1].content.parts[0].text) == {"score": 1}
    known = get_type_hints(CompletionCreateParamsNonStreaming)
    for body in bodies:
        TypeAdapter(CompletionCreateParamsNonStreaming).validate_python(body)
        assert set(body) <= set(known), "a field that the official API does not have"


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [400, 404, 422, 501])
async def test_a_server_without_tools_or_schema_support_is_named_not_called_an_outage(status):
    async def respond(_value):
        return httpx.Response(status, json={"error": {"message": "private vendor detail"}})

    configured = model(family("openai-compatible"), respond)
    structured = request(tools=False)
    structured.config.response_json_schema = SCHEMA
    for value, missing in ((request(), "tool calls"), (structured, "JSON-schema output")):
        with pytest.raises(ModelProviderError, match=missing) as error:
            await run(configured, value)
        assert error.value.code == "capability_refused" and "private" not in str(error.value)
    with pytest.raises(ModelProviderError) as error:
        await run(configured, request(tools=False))
    assert error.value.code == "model_unavailable"


def served_as(name):
    async def respond(value):
        return httpx.Response(200, json={**behaves(json.loads(value.content)), "model": name})

    return model(family("openai-compatible"), respond)


@pytest.mark.asyncio
async def test_another_model_answering_is_reported_and_is_no_evidence():
    configured = family("openai-compatible")["model"]
    for name in (configured, configured + "-2026-10-01", "vendor/" + configured, "fixture-001", None):
        report = await run_conformance(served_as(name), repeats=1, clock=lambda: NOW)
        assert report["status"] == "passed", name
        assert report["servedModels"] == ([name] if name else [])
    for name in ("cheaper-model-001", configured + "2", "other-" + configured):
        report = await run_conformance(served_as(name), repeats=1, clock=lambda: NOW)
        failed = [item["id"] for item in report["checks"] if not item["passed"]]
        assert report["status"] == "failed" and failed == ["answers-as-the-configured-model"]
        assert report["servedModels"] == [name], "the operator can see who answered"


@pytest.mark.asyncio
async def test_a_failed_check_says_which_capability_was_refused():
    async def respond(_value):
        return httpx.Response(400)

    report = await run_conformance(model(family("openai-compatible"), respond), repeats=1, clock=lambda: NOW)
    assert report["status"] == "failed"
    assert {item["errorCode"] for item in report["checks"][:3]} == {"capability_refused"}


# The trial kit: what a first-time operator runs with only a gateway's own instructions. ----


class Gateway(BaseHTTPRequestHandler):
    reply, seen = None, []

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        self.seen.append((self.path, self.headers["authorization"], body))
        payload = json.dumps(self.reply).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_arguments):
        pass


@pytest.fixture
def gateway():
    server = HTTPServer(("127.0.0.1", 0), Gateway)
    Gateway.seen = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/v1"
    server.shutdown()


def trial(url, key_file):
    command = [sys.executable, str(KIT / "try_it.py"), "--base-url", url, "--model", "fixture-model-001", "--key-file", str(key_file)]
    return subprocess.run(command, capture_output=True, text=True, timeout=60)


def test_the_kit_runs_with_the_official_client_and_judges_the_answer(gateway, tmp_path):
    key = tmp_path / "key"
    key.write_text("trial-key-0123456789\n")
    good = {"note": "Coverage is complete for two curves; calibration is missing.", "evidenceIds": ["curve:GR"]}
    cases = [
        (good, 0, "PASS"),
        ({**good, "evidenceIds": ["curve:MADE_UP"]}, 1, "evidenceIds"),
        ({**good, "note": ""}, 1, "note"),
        ({**good, "netPay": 40}, 1, "netPay"),
        ("The log looks good.", 1, "JSON"),
    ]
    for value, code, shown in cases:
        Gateway.reply = official_reply(content=value if isinstance(value, str) else json.dumps(value))
        result = trial(gateway, key)
        assert (result.returncode, shown in result.stdout) == (code, True), result.stdout + result.stderr
        assert "trial-key" not in result.stdout + result.stderr
    path, authorization, body = Gateway.seen[0]
    assert (path, authorization) == ("/v1/chat/completions", "Bearer trial-key-0123456789")
    assert body["response_format"]["json_schema"]["schema"] == json.loads((KIT / "schema.json").read_text())
    Gateway.reply = {**official_reply(content=json.dumps(good)), "model": "cheaper-model"}
    result = trial(gateway, key)
    assert result.returncode == 1 and "cheaper-model" in result.stdout, "another model must not pass quietly"


def test_the_kit_uses_exactly_what_geowiz_sends():
    fixture = KIT.parents[1] / "servers/geowiz/tests/fixtures/synthesis-schema.json"
    assert json.loads((KIT / "schema.json").read_text()) == json.loads(fixture.read_text())


@pytest.mark.asyncio
@pytest.mark.skipif("OPENAI_COMPATIBLE_CONFIG" not in os.environ, reason="opt-in: needs a real server")
async def test_the_adapter_works_against_a_real_server():
    config = read_private_config(os.environ["OPENAI_COMPATIBLE_CONFIG"], require_qualification=False)
    configured = ConfiguredModel(config.agent)
    assert (await run_conformance(configured, repeats=1))["status"] == "passed"
    structured = request("Give a score between 0 and 1.", tools=False)
    structured.config.response_json_schema = SCHEMA
    assert set(json.loads((await run(configured, structured))[-1].content.parts[0].text)) == {"score"}
