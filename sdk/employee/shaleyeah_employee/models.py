"""The model an employee talks to: private, explicit, budgeted and checked on every turn.

`ConfiguredModel` wraps one trusted profile (see `model_profiles`) and the adapter for its
provider (see `model_adapters`). It resolves the credential at the moment of use, keeps it
out of logs, input and output, and never switches to another model or provider.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import aclosing, asynccontextmanager
from contextvars import ContextVar
from importlib.metadata import version
from pathlib import Path
from typing import Any

from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from pydantic import PrivateAttr
from shaleyeah_mcp import FileBearerCredential

from .model_adapters import family, native_adapter, refuse_cut_off
from .model_profiles import (
    ModelProviderError,
    ReferenceConfig,
    parse_model_profile,
    parse_reference_config,
    public_profile,
)
from .model_qualification import read_private_config

__all__ = [
    "ConfiguredModel",
    "ModelProviderError",
    "ReferenceConfig",
    "begin_model_budget",
    "enforce_model_budget",
    "native_adapter",
    "parse_model_profile",
    "parse_reference_config",
    "public_profile",
    "read_private_config",
    "resolve_file_credential",
    "resolve_profile_secrets",
]

_SECRETS: ContextVar[tuple[str, ...]] = ContextVar("employee_model_log_secrets", default=())
_COUNT_QUALIFICATIONS = frozenset({"provider-count", "conservative-bound"})


def _install_log_guard():
    """Native adapters log before yielding; scrub at record creation in this async scope."""
    previous = logging.getLogRecordFactory()
    if getattr(previous, "_employee_scoped_guard", False):
        return

    def guarded(*args, **kwargs):
        record = previous(*args, **kwargs)
        secrets = _SECRETS.get()
        if secrets:
            message = (
                "Model adapter debug detail suppressed"
                if record.levelno <= logging.DEBUG
                else record.getMessage()
            )
            for secret in secrets:
                message = message.replace(secret, "[REDACTED]")
                if record.stack_info:
                    record.stack_info = record.stack_info.replace(secret, "[REDACTED]")
            record.msg, record.args = message, ()
            if record.exc_info:
                safe = ModelProviderError("Model operation failed; vendor detail suppressed")
                record.exc_info, record.exc_text = (ModelProviderError, safe, None), None
        return record

    guarded._employee_scoped_guard = True
    logging.setLogRecordFactory(guarded)


async def resolve_file_credential(owner: dict[str, str], reference: str, purpose: str) -> str:
    # Owner and purpose are validated by the trusted profile; adapters for secret managers implement this same interface.
    if (
        not owner
        or purpose not in {"agent", "synthesis", "judge"}
        or not reference.startswith("file:/")
    ):
        raise ModelProviderError("Model credential unavailable", "credential_unavailable")
    try:
        return await FileBearerCredential(Path(reference[5:]))()
    except Exception:
        raise ModelProviderError("Model credential unavailable", "credential_unavailable") from None


async def resolve_profile_secrets(profile: dict[str, Any], resolve: Any) -> tuple[str, ...]:
    """Resolve a profile's key now. Returns (key, reference), or nothing for a local server
    that runs without a key. Neither value may appear in model input or output."""
    if profile["credentialRef"] is None:
        return ()
    try:
        key = await resolve(copy.deepcopy(profile["owner"]), profile["credentialRef"], profile["purpose"])
    except Exception:
        raise ModelProviderError("Model credential unavailable", "credential_unavailable") from None
    if not isinstance(key, str) or not 8 <= len(key) <= 4096 or any(item.isspace() for item in key):
        raise ModelProviderError("Model credential unavailable", "credential_unavailable")
    return key, profile["credentialRef"]


def _reject_reflection(text: str, secrets: tuple[str, ...]) -> None:
    if any(secret in text for secret in secrets):
        raise ModelProviderError("Invalid model output or secret reflection")


class ConfiguredModel(BaseLlm):
    _profile: dict[str, Any] | None = PrivateAttr(default=None)
    _resolve: Any = PrivateAttr()
    _factory: Any = PrivateAttr()
    _request_guard: Any = PrivateAttr(default=None)

    def __init__(
        self,
        profile=None,
        *,
        resolve_credential=resolve_file_credential,
        adapter_factory=native_adapter,
        request_guard=None,
    ):
        parsed = parse_model_profile(profile) if profile is not None else None
        super().__init__(model=parsed["model"] if parsed else "unconfigured")
        self._profile, self._resolve, self._factory = parsed, resolve_credential, adapter_factory
        self._request_guard = request_guard

    def trusted_profile(self) -> dict[str, Any]:
        """A copy of the full profile, for trusted host code only; never put it in output."""
        if self._profile is None:
            raise ModelProviderError("Missing model provider configuration")
        return copy.deepcopy(self._profile)

    def _check_capabilities(self, config) -> None:
        capabilities = self._profile["capabilities"]
        structured = config.response_schema is not None or config.response_json_schema is not None
        if (config.tools and not capabilities["toolUse"]) or (
            structured
            and not (capabilities["structuredOutput"] and family(self._profile).structured_output)
        ):
            raise ModelProviderError("Unsupported model capability")

    def prepare_request(self, llm_request):
        if self._profile is None:
            raise ModelProviderError("Missing model provider configuration")
        profile, limits = self._profile, self._profile["limits"]
        self._check_capabilities(llm_request.config)
        request = llm_request.model_copy(deep=True)
        request.model = profile["model"]
        request.config.max_output_tokens = limits["maxOutputTokens"]
        # Transport, caching and provider-specific overrides cannot replace this trusted binding.
        request.config.http_options = None
        request.config.cached_content = None
        # ADK adds telemetry labels after callbacks. No adapter uses them as model
        # input; normalize before both counting and sealed dispatch.
        request.config.labels = None
        request.cache_config = None
        request.cache_metadata = None
        if len(request.model_dump_json(exclude_none=True)) > limits["maxInputChars"]:
            raise ModelProviderError("Model input budget exhausted")
        return request

    @asynccontextmanager
    async def _adapter(self, request, subject: str) -> AsyncIterator[tuple[Any, tuple[str, ...]]]:
        """One owned adapter within the profile's time limit. Every failure becomes a safe
        error, and the adapter is closed even when the caller is cancelled."""
        adapter = log_token = None
        try:
            async with asyncio.timeout(self._profile["limits"]["timeoutMs"] / 1000):
                secrets = await resolve_profile_secrets(self._profile, self._resolve)
                serialized = request.model_dump_json(exclude_none=True)
                if any(secret in serialized for secret in secrets):
                    raise ModelProviderError("Secret in model input")
                _install_log_guard()
                log_token = _SECRETS.set(secrets)
                adapter = self._factory(copy.deepcopy(self._profile), secrets[0] if secrets else None)
                yield adapter, secrets
        except TimeoutError:
            raise ModelProviderError(f"{subject} timeout", "model_unavailable") from None
        except ModelProviderError:
            raise
        except Exception:
            raise ModelProviderError(f"{subject} unavailable", "model_unavailable") from None
        finally:
            await self._release(adapter, log_token, subject)

    @staticmethod
    async def _release(adapter, log_token, subject: str) -> None:
        try:
            if adapter and hasattr(adapter, "aclose"):
                await adapter.aclose()
        except Exception:
            raise ModelProviderError(f"{subject} cleanup failed") from None
        finally:
            if log_token is not None:
                _SECRETS.reset(log_token)

    async def count_tokens(self, llm_request):
        request = self.prepare_request(llm_request)
        async with self._adapter(request, "Token counter") as (adapter, secrets):
            receipt = await adapter.count_tokens(request)
            serialized = json.dumps(receipt)
            if (
                type(receipt.get("tokens")) is not int
                or receipt["tokens"] < 0
                or receipt.get("model") != self._profile["model"]
                or receipt.get("qualification") not in _COUNT_QUALIFICATIONS
                or any(secret in serialized for secret in secrets)
            ):
                raise ModelProviderError("Invalid token count")
            return receipt

    def _binding(self, response: LlmResponse) -> dict[str, Any]:
        return {
            "modelBinding": {
                **public_profile(self._profile),
                "adapterRevision": "google-adk@" + version("google-adk"),
                "clientRevision": family(self._profile).client_revision(),
                "reportedModelRevision": response.model_version,
            }
        }

    async def _collect(self, responses, secrets: tuple[str, ...]) -> list[LlmResponse]:
        """Hold a turn until it is complete: a secret split across chunks must not escape."""
        pending, total = [], 0
        async for response in responses:
            content = response.model_dump_json(exclude_none=True)
            total += len(content)
            if total > self._profile["limits"]["maxOutputTokens"] * 64:
                raise ModelProviderError("Invalid model output or secret reflection")
            _reject_reflection(content, secrets)
            refuse_cut_off(response.finish_reason)
            if response.error_code or response.error_message:
                raise ModelProviderError("Model provider unavailable", "model_unavailable")
            response.custom_metadata = self._binding(response)
            pending.append(response)
        parts = [part for item in pending if item.content for part in item.content.parts or []]
        _reject_reflection("".join(part.text or "" for part in parts), secrets)
        return pending

    async def generate_content_async(
        self, llm_request: LlmRequest, stream=False
    ) -> AsyncGenerator[LlmResponse]:
        request = self.prepare_request(llm_request)
        if self._request_guard is not None:
            await self._request_guard(request)
        async with self._adapter(request, "Model provider") as (adapter, secrets):
            async with aclosing(adapter.generate_content_async(request, stream=stream)) as responses:
                pending = await self._collect(responses, secrets)
        for response in pending:
            yield response


def begin_model_budget(callback_context):
    callback_context.state["temp:model_requests"] = 0
    callback_context.state["temp:context_blocked"] = False


def enforce_model_budget(profile, callback_context, llm_request):
    del llm_request
    current = callback_context.state.get("temp:model_requests", 0) + 1
    if current > profile["limits"]["maxRequests"]:
        raise ModelProviderError("Model request budget exhausted", "request_limit")
    callback_context.state["temp:model_requests"] = current
