"""One small adapter per provider family, behind the same two operations (#816).

    generate_content_async(request)   one model turn, as an ADK LlmResponse
    count_tokens(request)             the input size of exactly that turn

Only public vendor and ADK interfaces are used, so a framework upgrade cannot silently
change what is sent or counted. Each adapter owns its HTTP client: redirects and
environment proxies are off, and the endpoint comes only from the trusted profile.

To add a provider, write a builder and register it in `_FAMILIES`.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import ssl
import stat
from collections import defaultdict, deque
from collections.abc import AsyncGenerator, Callable
from dataclasses import dataclass
from importlib.metadata import version
from typing import Any

import httpx
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types

from .model_profiles import ModelProviderError

_TOOL_ID = re.compile(r"[a-zA-Z0-9_-]{1,64}")
_TRANSIENT = frozenset({408, 409, 429, 500, 502, 503, 504, 529})
_REFUSED = frozenset({400, 404, 422, 501})
_MAX_RESPONSE_BYTES = 8_388_608


def _unavailable() -> ModelProviderError:
    return ModelProviderError("Model provider unavailable", "model_unavailable")


def _capability_refused(body: dict[str, Any]) -> ModelProviderError | None:
    """Name what the server probably lacks, so an operator does not look for an outage."""
    used = {"tools": "tool calls", "response_format": "JSON-schema output"}
    missing = " and ".join(text for field, text in used.items() if field in body)
    if not missing:
        return None
    message = f"The model server refused a request that uses {missing}. Check that it supports this"
    return ModelProviderError(message, "capability_refused")


def _receipt(request: LlmRequest, tokens: int, qualification: str, counter: tuple[str, str]) -> dict[str, Any]:
    return {
        "tokens": tokens,
        "model": request.model,
        "qualification": qualification,
        "counter": {"id": counter[0], "version": counter[1]},
    }


def conservative_count(request: LlmRequest, wire: dict[str, Any]) -> dict[str, Any]:
    """An upper bound for providers without a public token counter.

    Text tokenizers emit at most one token per UTF-8 byte, so the size of the whole JSON
    request, plus a margin for the control tokens around each message and tool, is never
    below the real count. The budget therefore blocks early rather than overrun.
    """
    size = len(json.dumps(wire, ensure_ascii=False, separators=(",", ":")).encode())
    margin = 16 * (len(wire["messages"]) + len(wire.get("tools") or []) + 1)
    return _receipt(request, size + margin, "conservative-bound", ("utf8-byte-bound", "1"))


# Request pieces shared by the message-based families ---------------------------------


def _instruction(config: types.GenerateContentConfig) -> str | None:
    value = config.system_instruction
    if value is None or isinstance(value, str):
        return value or None
    if isinstance(value, types.Content):
        return "\n".join(part.text for part in value.parts or [] if part.text) or None
    raise ModelProviderError("Unsupported model input")


def _declarations(config: types.GenerateContentConfig) -> list[types.FunctionDeclaration]:
    found = []
    for tool in config.tools or []:
        if not isinstance(tool, types.Tool) or not tool.function_declarations:
            raise ModelProviderError("Unsupported model capability")
        found += tool.function_declarations
    return found


def _with_paired_tool_ids(contents: list[types.Content]) -> list[types.Content]:
    """Give every tool call and its result the same valid ID; ADK may leave IDs empty."""
    contents = [content.model_copy(deep=True) for content in contents]
    waiting: dict[tuple[str | None, str | None], deque[str]] = defaultdict(deque)
    issued = 0
    for part in (part for content in contents for part in content.parts or []):
        call, reply = part.function_call, part.function_response
        item = call or reply
        if item is None or _TOOL_ID.fullmatch(item.id or ""):
            continue
        original = (item.id, item.name)
        if call:
            issued += 1
            item.id = f"call_{issued}"
            waiting[original].append(item.id)
        elif waiting[original]:
            item.id = waiting[original].popleft()
        else:
            raise ModelProviderError("Unsupported model input")
    return contents


# Gemini: direct API and Vertex AI -----------------------------------------------------


class _Captured(Exception):
    """Raised in place of a network call once the request body is known."""


class _CaptureTransport(httpx.AsyncBaseTransport):
    def __init__(self):
        self.body: dict[str, Any] | None = None

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        self.body = json.loads(await request.aread())
        raise _Captured()


class _GeminiAdapter:
    def __init__(self, profile: dict[str, Any], key: str, transport: Any):
        self._profile, self._key = profile, key
        self._vertex = profile["provider"] == "vertex-gemini"
        self._client = self._connect(transport)
        self._model = self._bind(self._client)

    def _connect(self, transport: Any):
        from google import genai

        limits = self._profile["limits"]
        options = types.HttpOptions(
            base_url=self._profile["endpoint"],
            api_version="v1" if self._vertex else "v1beta",
            timeout=limits["timeoutMs"],
            retry_options=types.HttpRetryOptions(attempts=limits["maxAttempts"]),
            httpx_async_client=httpx.AsyncClient(trust_env=False, follow_redirects=False, transport=transport),
        )
        if not self._vertex:
            return genai.Client(api_key=self._key, vertexai=False, enterprise=False, http_options=options)
        from google.oauth2.credentials import Credentials

        deployment = self._profile["deployment"]
        return genai.Client(
            vertexai=True,
            enterprise=True,
            project=deployment["project"],
            location=deployment["region"],
            credentials=Credentials(token=self._key),
            http_options=options,
        )

    def _bind(self, client: Any):
        from google.adk.models.google_llm import Gemini

        class BoundGemini(Gemini):
            # The documented way to give ADK's Gemini an explicit client.
            @property
            def api_client(self):
                return client

        return BoundGemini(model=self._profile["model"])

    async def generate_content_async(self, request: LlmRequest, stream: bool = False):
        async for response in self._model.generate_content_async(request, stream=stream):
            yield response

    async def _wire(self, request: LlmRequest) -> dict[str, Any]:
        """The body ADK would send, captured before any network access."""
        capture = _CaptureTransport()
        client = self._connect(capture)
        try:
            async for _response in self._bind(client).generate_content_async(request.model_copy(deep=True)):
                break
        except _Captured:
            pass
        finally:
            await client.aio.aclose()
        if capture.body is None:
            raise _unavailable()
        return capture.body

    async def count_tokens(self, request: LlmRequest) -> dict[str, Any]:
        wire = await self._wire(request)
        if self._vertex:
            fields = ("contents", "systemInstruction", "tools", "generationConfig")
            body = {name: wire[name] for name in fields if name in wire}
        else:
            # The Developer API counts a whole generation request; the SDK's typed fields do not.
            body = {"generateContentRequest": {"model": "models/" + request.model, **wire}}
        result = await self._client.aio.models.count_tokens(
            model=request.model,
            contents=None,
            config=types.CountTokensConfig(http_options=types.HttpOptions(extra_body=body)),
        )
        return _receipt(request, result.total_tokens, "provider-count",
                        ("gemini.count-tokens", "google-genai-" + version("google-genai")))

    async def aclose(self) -> None:
        await self._client.aio.aclose()


# Claude: direct API, Vertex AI, Bedrock and Azure ---------------------------------------


def _claude_client(profile: dict[str, Any], key: str, transport: Any):
    import anthropic
    import httpx2

    limits, deployment = profile["limits"], profile.get("deployment")
    options = {
        "base_url": profile["endpoint"],
        "timeout": limits["timeoutMs"] / 1000,
        "max_retries": limits["maxAttempts"] - 1,
        "http_client": httpx2.AsyncClient(trust_env=False, follow_redirects=False, transport=transport),
    }
    provider = profile["provider"]
    if provider == "vertex-anthropic":
        options["base_url"] += "/v1"
        return anthropic.AsyncAnthropicVertex(
            project_id=deployment["project"], region=deployment["region"], access_token=key, **options
        )
    if provider == "bedrock-anthropic":
        return anthropic.AsyncAnthropicBedrock(aws_region=deployment["region"], api_key=key, **options)
    if provider == "foundry-anthropic":
        return anthropic.AsyncAnthropicFoundry(api_key=key, **options)
    return anthropic.AsyncAnthropic(api_key=key, **options)


class _AnthropicAdapter:
    def __init__(self, profile: dict[str, Any], key: str, transport: Any):
        self._profile = profile
        self._client = _claude_client(profile, key, transport)

    def _message(self, request: LlmRequest) -> dict[str, Any]:
        from google.adk.models.anthropic_llm import (
            content_to_message_param,
            function_declaration_to_tool_param,
        )

        config = request.config
        if config.thinking_config is not None:
            raise ModelProviderError("Unsupported model capability")
        value = {
            "model": request.model,
            "messages": [content_to_message_param(item) for item in _with_paired_tool_ids(request.contents)],
        }
        tools = [function_declaration_to_tool_param(item) for item in _declarations(config)]
        optional = {"system": _instruction(config), "tools": tools, "tool_choice": {"type": "auto"} if tools else None}
        return {**value, **{name: item for name, item in optional.items() if item}}

    async def generate_content_async(self, request: LlmRequest, stream: bool = False):
        del stream  # ConfiguredModel releases a turn only once it is complete and checked.
        from google.adk.models.anthropic_llm import message_to_generate_content_response

        config = request.config
        sampling = {name: getattr(config, name) for name in ("temperature", "top_p", "stop_sequences")}
        message = await self._client.messages.create(
            **self._message(request),
            max_tokens=config.max_output_tokens,
            **{name: value for name, value in sampling.items() if value is not None},
        )
        if message.stop_reason == "refusal":
            raise ModelProviderError("Model declined the request", "model_refused")
        response = message_to_generate_content_response(message)
        response.model_version = message.model
        yield response

    async def count_tokens(self, request: LlmRequest) -> dict[str, Any]:
        value = self._message(request)
        if self._profile["provider"] == "bedrock-anthropic":
            # The Bedrock client has no token counting.
            return conservative_count(request, {**value, "max_tokens": request.config.max_output_tokens})
        result = await self._client.messages.count_tokens(**value)
        return _receipt(request, result.input_tokens, "provider-count",
                        ("anthropic.count-tokens", "anthropic-" + version("anthropic")))

    async def aclose(self) -> None:
        await self._client.close()


# OpenAI-compatible: other vendors, Azure OpenAI, local servers and internal gateways -----


def _tls(trust: dict[str, Any]) -> ssl.SSLContext:
    """Normal certificate checks, plus the operator's private CA and client certificate."""
    context = ssl.create_default_context(cafile=trust["caFile"])
    if trust["clientKeyFile"]:
        info = os.lstat(trust["clientKeyFile"])
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_uid != os.getuid():
            raise ModelProviderError("Invalid model provider configuration")
        context.load_cert_chain(trust["clientCertificateFile"], trust["clientKeyFile"])
    return context


def _chat_messages(content: types.Content) -> list[dict[str, Any]]:
    """One ADK turn as chat messages: tool results come first, each as its own message."""
    results, texts, calls = [], [], []
    for part in content.parts or []:
        if part.function_response:
            reply = part.function_response
            results.append({"role": "tool", "tool_call_id": reply.id, "content": json.dumps(reply.response or {})})
        elif part.function_call:
            call = part.function_call
            function = {"name": call.name, "arguments": json.dumps(call.args or {})}
            calls.append({"id": call.id, "type": "function", "function": function})
        elif part.text is not None:
            if not part.thought:
                texts.append(part.text)
        else:
            raise ModelProviderError("Unsupported model input")
    if not texts and not calls:
        return results
    message: dict[str, Any] = {
        "role": "assistant" if content.role == "model" else "user",
        "content": "\n".join(texts) or None,
    }
    if calls:
        message["tool_calls"] = calls
    return [*results, message]


def _chat_tool(declaration: types.FunctionDeclaration) -> dict[str, Any]:
    # ADK's public converter turns either schema form into plain JSON Schema.
    from google.adk.models.anthropic_llm import function_declaration_to_tool_param

    tool = function_declaration_to_tool_param(declaration)
    return {
        "type": "function",
        "function": {"name": tool["name"], "description": tool["description"], "parameters": tool["input_schema"]},
    }


def _json_schema(config: types.GenerateContentConfig) -> dict[str, Any] | None:
    schema = config.response_json_schema if config.response_json_schema is not None else config.response_schema
    if schema is None or isinstance(schema, dict):
        return schema
    if hasattr(schema, "model_json_schema") and isinstance(schema, type):
        return schema.model_json_schema()
    raise ModelProviderError("Unsupported model capability")


def refuse_cut_off(reason: Any) -> None:
    """A reply that reached its length limit looks whole, and may miss the blocker that came last."""
    if reason in (types.FinishReason.MAX_TOKENS, "length"):
        raise ModelProviderError("Model reply was cut off at its length limit", "reply_incomplete")


def _chat_response(reply: Any) -> LlmResponse:
    choice = reply["choices"][0]
    # First of all, because the arguments of a tool call that was cut off are not even JSON.
    refuse_cut_off(choice.get("finish_reason"))
    message = choice["message"]
    if message.get("refusal"):
        raise ModelProviderError("Model declined the request", "model_refused")
    parts = [types.Part(text=message["content"])] if message.get("content") else []
    for call in message.get("tool_calls") or []:
        arguments = json.loads(call["function"]["arguments"] or "{}")
        if not isinstance(arguments, dict):
            raise ValueError("tool arguments")
        parts.append(types.Part(function_call=types.FunctionCall(
            id=call["id"], name=call["function"]["name"], args=arguments)))
    usage = reply.get("usage") or {}
    return LlmResponse(
        content=types.Content(role="model", parts=parts),
        model_version=reply.get("model"),
        usage_metadata=types.GenerateContentResponseUsageMetadata(
            prompt_token_count=usage.get("prompt_tokens"),
            candidates_token_count=usage.get("completion_tokens"),
            total_token_count=usage.get("total_tokens"),
        ),
    )


class _OpenAICompatibleAdapter:
    def __init__(self, profile: dict[str, Any], key: str | None, transport: Any):
        self._profile = profile
        api_version = profile["deployment"]["apiVersion"]
        self._client = httpx.AsyncClient(
            headers={"authorization": f"Bearer {key}"} if key else {},
            params={"api-version": api_version} if api_version else None,
            timeout=profile["limits"]["timeoutMs"] / 1000,
            verify=_tls(profile["trust"]),
            trust_env=False,
            follow_redirects=False,
            transport=transport,
        )

    def _body(self, request: LlmRequest) -> dict[str, Any]:
        config, instruction = request.config, _instruction(request.config)
        messages = [{"role": "system", "content": instruction}] if instruction else []
        for content in _with_paired_tool_ids(request.contents):
            messages += _chat_messages(content)
        body: dict[str, Any] = {
            "model": request.model,
            "messages": messages,
            self._profile["deployment"]["maxTokensField"]: config.max_output_tokens,
        }
        tools = [_chat_tool(item) for item in _declarations(config)]
        if tools:
            body.update(tools=tools, tool_choice="auto")
        schema = _json_schema(config)
        if schema is not None:
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "result", "schema": schema}}
        optional = {"temperature": config.temperature, "top_p": config.top_p, "stop": config.stop_sequences}
        return {**body, **{name: value for name, value in optional.items() if value is not None}}

    async def _post(self, body: dict[str, Any]) -> Any:
        """Retry only failures that are safe and likely to clear, within the attempt limit."""
        attempts = self._profile["limits"]["maxAttempts"]
        for attempt in range(1, attempts + 1):
            try:
                response = await self._client.post(self._profile["endpoint"] + "/chat/completions", json=body)
                status = response.status_code
            except httpx.TransportError:
                status = 503
            if status == 200:
                if len(response.content) > _MAX_RESPONSE_BYTES:
                    raise ModelProviderError("Invalid model output or secret reflection")
                return response.json()
            if status in _REFUSED and (refused := _capability_refused(body)):
                raise refused
            if status not in _TRANSIENT or attempt == attempts:
                break
            await asyncio.sleep(min(0.25 * 2 ** (attempt - 1), 1))
        raise _unavailable()

    async def generate_content_async(self, request: LlmRequest, stream: bool = False) -> AsyncGenerator[LlmResponse]:
        del stream  # ConfiguredModel releases a turn only once it is complete and checked.
        reply = await self._post(self._body(request))
        try:
            yield _chat_response(reply)
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            raise ModelProviderError("Invalid model output or secret reflection") from None

    async def count_tokens(self, request: LlmRequest) -> dict[str, Any]:
        return conservative_count(request, self._body(request))

    async def aclose(self) -> None:
        await self._client.aclose()


# Registry -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Family:
    build: Callable[[dict[str, Any], Any, Any], Any]
    client_package: str
    structured_output: bool

    def client_revision(self) -> str:
        return f"{self.client_package}@{version(self.client_package)}"


_GEMINI = Family(_GeminiAdapter, "google-genai", True)
# ADK's Claude path has no response-schema support; server synthesis uses its own adapter.
_CLAUDE = Family(_AnthropicAdapter, "anthropic", False)
_FAMILIES = {
    "gemini": _GEMINI,
    "vertex-gemini": _GEMINI,
    "anthropic": _CLAUDE,
    "vertex-anthropic": _CLAUDE,
    "bedrock-anthropic": _CLAUDE,
    "foundry-anthropic": _CLAUDE,
    "openai-compatible": Family(_OpenAICompatibleAdapter, "httpx", True),
}


def family(profile: dict[str, Any]) -> Family:
    return _FAMILIES[profile["provider"]]


def native_adapter(profile: dict[str, Any], key: str | None, *, transport: Any = None) -> Any:
    """Build the adapter for a parsed profile. `transport` replaces the network in tests."""
    return family(profile).build(profile, key, transport)
