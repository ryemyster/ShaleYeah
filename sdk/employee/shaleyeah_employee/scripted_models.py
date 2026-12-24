"""Stand-ins for every supported model family, for the tests of a role package.

A script says what the model does: call a tool, or answer. Each step goes through the family's real
adapter with an offline transport. This proves the wiring and the role's limits on each family. It
says nothing about the judgment of a real model.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Mapping, Sequence
from secrets import token_urlsafe
from typing import Any

import httpx
import httpx2

from .models import native_adapter

Call = tuple[str, Mapping[str, Any]]
Step = str | Call | list[Call]
"""An answer, the name and arguments of a tool to call, or several calls at once, as real models make them."""

SERVED_MODEL = "scripted-model-001"
_PUBLIC = {"network": "public", "caFile": None, "clientCertificateFile": None, "clientKeyFile": None}
_DEPLOYMENT = {"project": None, "region": None, "apiVersion": None, "maxTokensField": "max_tokens"}


def _family(endpoint: str, residency: str, *, network: str = "public", **deployment: str) -> dict[str, Any]:
    return {
        "endpoint": endpoint,
        "residency": residency,
        "trust": {**_PUBLIC, "network": network},
        "deployment": {**_DEPLOYMENT, **deployment},
    }


_VERTEX = "aiplatform.googleapis.com"
FAMILIES: dict[str, dict[str, Any]] = {
    "gemini": _family("https://generativelanguage.googleapis.com", "vendor-hosted"),
    "anthropic": _family("https://api.anthropic.com", "vendor-hosted"),
    "openai-compatible": _family("https://models.internal.example/v1", "on-premises", network="private"),
    "vertex-gemini": _family(
        f"https://us-central1-{_VERTEX}", "customer-cloud", project="operator-project", region="us-central1"
    ),
    "vertex-anthropic": _family(
        f"https://{_VERTEX}", "customer-cloud", project="operator-project", region="global"
    ),
    "bedrock-anthropic": _family(
        "https://bedrock-runtime.us-east-1.amazonaws.com", "customer-cloud", region="us-east-1"
    ),
    "foundry-anthropic": _family(
        "https://operator-resource.services.ai.azure.com/anthropic", "customer-cloud"
    ),
}


def scripted_configuration(provider: str, owner: Mapping[str, str], **limits: int) -> dict[str, Any]:
    """A model configuration of this family for `parse_reference_config`."""

    def profile(purpose: str) -> dict[str, Any]:
        return {
            "version": "0.2.0",
            "id": f"scripted-{purpose}",
            "revision": "r1",
            "purpose": purpose,
            "owner": dict(owner),
            "provider": provider,
            "model": "scripted-judge-001" if purpose == "judge" else SERVED_MODEL,
            "modelRevision": "scripted-001",
            "credentialRef": f"secret:scripted-{purpose}",
            "capabilities": {"toolUse": True, "structuredOutput": True},
            "limits": {
                "timeoutMs": 30000, "maxAttempts": 1, "maxOutputTokens": 512, "maxRequests": 4,
                "maxInputChars": 262144, **limits,
            },
            **copy.deepcopy(FAMILIES[provider]),
        }

    family = FAMILIES[provider]
    return {
        "version": "0.2.0",
        **{purpose: profile(purpose) for purpose in ("agent", "synthesis", "judge")},
        "qualificationFile": None,
        "endpointPolicy": {
            "allowedEndpoints": [family["endpoint"]], "allowedResidency": [family["residency"]],
        },
    }


def model_reply(provider: str, step: Step) -> dict[str, Any]:
    """The answer to one request, as this family's API would write it."""
    calls = [] if isinstance(step, str) else step if isinstance(step, list) else [step]
    tools = [(f"call-{token_urlsafe(6)}", name, dict(arguments)) for name, arguments in calls]
    if provider.endswith("gemini"):
        parts = [{"functionCall": {"name": name, "args": given}} for _, name, given in tools]
        content = {"role": "model", "parts": parts or [{"text": step}]}
        return {"candidates": [{"content": content, "finishReason": "STOP"}], "modelVersion": SERVED_MODEL}
    if provider == "openai-compatible":
        message: dict[str, Any] = {"role": "assistant", "content": None if tools else step}
        if tools:
            message["tool_calls"] = [
                {"id": key, "type": "function", "function": {"name": name, "arguments": json.dumps(given)}}
                for key, name, given in tools
            ]
        return {"model": SERVED_MODEL, "choices": [{"message": message}]}
    blocks = [{"type": "tool_use", "id": key, "name": name, "input": given} for key, name, given in tools]
    return {
        "id": "scripted", "type": "message", "role": "assistant", "model": SERVED_MODEL,
        "content": blocks or [{"type": "text", "text": step}], "stop_reason": "tool_use" if tools else "end_turn",
        "usage": {"input_tokens": 400, "output_tokens": 16},
    }


class ScriptedModel:
    """Follows a script, one step for each request. A request after the last step fails."""

    def __init__(self, provider: str, script: Sequence[Step]):
        self.provider, self.script = provider, list(script)
        self.key = token_urlsafe(32)
        self.requests: list[dict[str, Any]] = []

    def options(self) -> dict[str, Any]:
        """The model options that a role's runtime and agent accept."""
        google = self.provider.endswith("gemini") or self.provider == "openai-compatible"
        package = httpx if google else httpx2

        async def resolve(owner: Any, reference: str, purpose: str) -> str:
            return self.key

        async def respond(request: Any) -> Any:
            status, body = self._answer(str(request.url), dict(request.headers), json.loads(request.content))
            return package.Response(status, json=body)

        return {
            "resolve_credential": resolve,
            "adapter_factory": lambda profile, secret: native_adapter(
                profile, secret, transport=package.MockTransport(respond)
            ),
        }

    def _answer(self, url: str, headers: dict[str, str], body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        sent = (headers.get(name, "") for name in ("x-goog-api-key", "x-api-key", "authorization"))
        if self.key not in {value.removeprefix("Bearer ") for value in sent}:
            return 401, {"error": {"message": "The request does not carry the resolved credential"}}
        if "count" in url.lower():
            return 200, {"totalTokens": 400, "input_tokens": 400}
        if len(self.requests) == len(self.script):
            return 500, {"error": {"message": "The script has no further step"}}
        self.requests.append(body)
        return 200, model_reply(self.provider, self.script[len(self.requests) - 1])
