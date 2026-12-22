"""Trusted model configuration: which model an employee runs on, and where (#816).

An operator writes these profiles in a private file. Prompts, tool arguments and model
output never choose a provider, an endpoint or a credential.

Profile 0.1.0 covers the two direct vendor APIs and keeps working unchanged. Profile
0.2.0 adds customer-cloud and OpenAI-compatible endpoints, and records where inference
runs (`residency`) and how the endpoint is trusted (`trust`). The TypeScript SDK applies
the same rules; both are tested against contracts/fixtures/model-profile-parity.json.
"""

from __future__ import annotations

import copy
import ipaddress
import json
import os
import re
import stat
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

ORIGINS = {
    "gemini": "https://generativelanguage.googleapis.com",
    "anthropic": "https://api.anthropic.com",
}
LIMITS = {
    "timeoutMs": 120_000,
    "maxAttempts": 3,
    "maxOutputTokens": 16_384,
    "maxRequests": 100,
    "maxInputChars": 262_144,
}
RESIDENCIES = frozenset({"vendor-hosted", "customer-cloud", "on-premises"})
_PURPOSES = frozenset({"agent", "synthesis", "judge"})
_IDENTIFIER = re.compile(r"[A-Za-z0-9_.:/-]{1,128}")
_REFERENCE = re.compile(r"(?:secret|file|identity):[^\s]+")
# One strict shape for every endpoint: no user info, query, fragment or trailing slash.
_ENDPOINT = re.compile(
    r"(https?)://(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::[0-9]{1,5})?((?:/[A-Za-z0-9._~-]+)*)"
)
_REGION = re.compile(r"[a-z][a-z0-9-]{1,40}")
_PROJECT = re.compile(r"[a-z][a-z0-9-]{4,61}[a-z0-9]")
_API_VERSION = re.compile(r"[A-Za-z0-9.-]{1,32}")
_AZURE = re.compile(r"https://[a-z0-9][a-z0-9-]{1,62}\.services\.ai\.azure\.com/anthropic")
_LOOPBACK = [ipaddress.ip_network(item) for item in ("127.0.0.0/8", "::1/128")]
_PRIVATE = [
    ipaddress.ip_network(item)
    for item in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7")
]
# Never a model server: cloud metadata services, unspecified, multicast and mapped addresses.
_FORBIDDEN = [
    ipaddress.ip_network(item)
    for item in (
        "0.0.0.0/8", "169.254.0.0/16", "224.0.0.0/3",
        "::/128", "::ffff:0:0/96", "fe80::/10", "ff00::/8",
    )
]
_BASE_KEYS = {
    "version", "id", "revision", "purpose", "owner", "provider", "model", "modelRevision",
    "endpoint", "credentialRef", "capabilities", "limits",
}
_NO_FILES = {"caFile": None, "clientCertificateFile": None, "clientKeyFile": None}
# Neither the credential nor the operator's certificate paths leave the trusted process.
_PRIVATE_KEYS = frozenset({"credentialRef", "trust"})


class ModelProviderError(RuntimeError):
    """Safe errors exclude raw vendor causes and trusted secret references."""

    def __init__(self, message: str, code: str = "model_failed"):
        super().__init__(message)
        self.code = code


def _require(condition: Any) -> None:
    if not condition:
        raise ValueError()


def _exact(value: Any, keys: set[str]) -> None:
    _require(isinstance(value, dict) and set(value) == keys)


def _matches(pattern: re.Pattern[str], value: Any) -> bool:
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _check_common(value: dict[str, Any]) -> None:
    _require(value["purpose"] in _PURPOSES)
    _require(all(_matches(_IDENTIFIER, value[key]) for key in ("id", "revision", "model", "modelRevision")))
    _require("latest" not in value["model"].lower())
    _exact(value["owner"], {"customerId", "employeeId"})
    _require(all(_matches(_IDENTIFIER, item) for item in value["owner"].values()))
    _exact(value["capabilities"], {"toolUse", "structuredOutput"})
    _require(all(type(item) is bool for item in value["capabilities"].values()))
    _exact(value["limits"], set(LIMITS))
    _require(
        all(
            type(value["limits"][key]) is int and 1 <= value["limits"][key] <= maximum
            for key, maximum in LIMITS.items()
        )
    )


def _check_reference(value: Any) -> None:
    _require(_matches(_REFERENCE, value) and len(value) <= 512)


def _address_network(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> str:
    _require(not any(address in network for network in _FORBIDDEN))
    if any(address in network for network in _LOOPBACK):
        return "loopback"
    return "private" if any(address in network for network in _PRIVATE) else "public"


def _host_network(host: str) -> str | None:
    """The network an address literal belongs to; None for a DNS name, whose network only
    the operator can state."""
    if host == "localhost":
        return "loopback"
    if host.startswith("["):
        return _address_network(ipaddress.IPv6Address(host[1:-1]))
    labels = host.split(".")
    if labels[-1][:1].isalpha():
        _require(all(label and label[0] != "-" and label[-1] != "-" for label in labels))
        return None
    # A last label that starts with a digit must be a plain dotted address: forms such as
    # "2130706433" or "0x7f.1" are read as 127.0.0.1 by some HTTP clients.
    return _address_network(ipaddress.IPv4Address(host))


def _check_endpoint(value: dict[str, Any]) -> None:
    endpoint, network = value["endpoint"], value["trust"]["network"]
    match = _ENDPOINT.fullmatch(endpoint) if isinstance(endpoint, str) and len(endpoint) <= 512 else None
    _require(match)
    _require(not {".", ".."} & set(match[3].split("/")))
    actual = _host_network(match[2])
    _require(actual == network if actual or network == "loopback" else True)
    _require(match[1] == "https" or network == "loopback")


def _check_trust(value: Any) -> None:
    _exact(value, {"network", *_NO_FILES})
    _require(value["network"] in {"public", "private", "loopback"})
    for key in _NO_FILES:
        path = value[key]
        _require(
            path is None
            or isinstance(path, str) and path.startswith("/") and len(path) <= 1024
            and ".." not in path.split("/")
        )
    _require((value["clientCertificateFile"] is None) == (value["clientKeyFile"] is None))


def _check_deployment(value: Any) -> None:
    _exact(value, {"project", "region", "apiVersion", "maxTokensField"})
    _require(value["project"] is None or _matches(_PROJECT, value["project"]))
    _require(value["region"] is None or _matches(_REGION, value["region"]))
    _require(value["apiVersion"] is None or _matches(_API_VERSION, value["apiVersion"]))
    _require(value["maxTokensField"] in {"max_tokens", "max_completion_tokens"})


def vertex_origin(region: str) -> str:
    if region == "global":
        return "https://aiplatform.googleapis.com"
    if region in {"us", "eu"}:
        return f"https://aiplatform.{region}.rep.googleapis.com"
    return f"https://{region}-aiplatform.googleapis.com"


def _vendor(value: dict[str, Any]) -> None:
    _require(value["endpoint"] == ORIGINS[value["provider"]] and value["residency"] == "vendor-hosted")


def _vertex(value: dict[str, Any]) -> None:
    deployment = value["deployment"]
    _require(deployment["project"] and deployment["region"])
    _require(value["endpoint"] == vertex_origin(deployment["region"]))
    _require(value["residency"] == "customer-cloud")


def _bedrock(value: dict[str, Any]) -> None:
    region = value["deployment"]["region"]
    _require(region and value["endpoint"] == f"https://bedrock-runtime.{region}.amazonaws.com")
    _require(value["residency"] == "customer-cloud")


def _foundry(value: dict[str, Any]) -> None:
    _require(_AZURE.fullmatch(value["endpoint"]) and value["residency"] == "customer-cloud")


# Providers whose hosts are known; anything else must use the OpenAI-compatible family.
_KNOWN_HOSTS: dict[str, Callable[[dict[str, Any]], None]] = {
    "gemini": _vendor,
    "anthropic": _vendor,
    "vertex-gemini": _vertex,
    "vertex-anthropic": _vertex,
    "bedrock-anthropic": _bedrock,
    "foundry-anthropic": _foundry,
}


def _check_v2(value: dict[str, Any]) -> None:
    _exact(value, _BASE_KEYS | {"deployment", "residency", "trust"})
    _check_common(value)
    _check_deployment(value["deployment"])
    _check_trust(value["trust"])
    _require(value["residency"] in RESIDENCIES)
    _check_endpoint(value)
    if value["provider"] == "openai-compatible":
        # Only a server on this machine may run without a key.
        if value["credentialRef"] is None:
            _require(value["trust"]["network"] == "loopback")
            return
    else:
        _KNOWN_HOSTS[value["provider"]](value)
        _require(value["trust"] == {"network": "public", **_NO_FILES})
        _require(value["deployment"]["apiVersion"] is None)
    _check_reference(value["credentialRef"])


def _check_v1(value: dict[str, Any]) -> None:
    _exact(value, _BASE_KEYS)
    _check_common(value)
    _require(value["endpoint"] == ORIGINS[value["provider"]])
    _check_reference(value["credentialRef"])


_PROFILE_VERSIONS = {"0.1.0": _check_v1, "0.2.0": _check_v2}


def parse_model_profile(value: Any) -> dict[str, Any]:
    try:
        _PROFILE_VERSIONS[value["version"]](value)
        return copy.deepcopy(value)
    except Exception:
        raise ModelProviderError("Invalid model provider configuration") from None


def public_profile(profile: dict[str, Any]) -> dict[str, Any]:
    return {key: copy.deepcopy(value) for key, value in profile.items() if key not in _PRIVATE_KEYS}


@dataclass(frozen=True)
class ReferenceConfig:
    agent: dict[str, Any] = field(repr=False)
    synthesis: dict[str, Any] = field(repr=False)
    judge: dict[str, Any] | None = field(repr=False)
    endpoint_policy: dict[str, Any] | None = field(default=None, repr=False)
    qualification_file: str | None = field(default=None, repr=False)

    def as_configuration(self) -> dict[str, Any]:
        """The validated file contents, so another trusted boundary can check them again."""
        value = {"version": self.agent["version"], "agent": self.agent, "synthesis": self.synthesis, "judge": self.judge}
        if self.endpoint_policy is not None:
            value |= {"endpointPolicy": self.endpoint_policy, "qualificationFile": self.qualification_file}
        return copy.deepcopy(value)


def _configuration(condition: Any, message: str) -> None:
    if not condition:
        raise ModelProviderError(message)


def _check_roles(config: ReferenceConfig) -> None:
    agent, synthesis = config.agent, config.synthesis
    _configuration(
        agent["purpose"] == "agent"
        and synthesis["purpose"] == "synthesis"
        and agent["owner"] == synthesis["owner"],
        "Invalid production provider configuration",
    )
    _configuration(
        agent["capabilities"]["toolUse"] and synthesis["capabilities"]["structuredOutput"],
        "Unsupported model capability",
    )
    if config.judge:
        references = {item["credentialRef"] for item in (agent, synthesis)} - {None}
        _configuration(
            config.judge["purpose"] == "judge"
            and config.judge["owner"] == agent["owner"]
            and config.judge["credentialRef"] not in references,
            "Invalid independent judge configuration",
        )


def _check_policy(config: ReferenceConfig) -> None:
    """0.2.0 only: the operator lists every endpoint and residency this employee may use."""
    policy = config.endpoint_policy
    profiles = [item for item in (config.agent, config.synthesis, config.judge) if item]
    try:
        _exact(policy, {"allowedEndpoints", "allowedResidency"})
        _require(all(isinstance(items, list) and items for items in policy.values()))
        _require(set(policy["allowedResidency"]) <= RESIDENCIES)
        _require(all(item["endpoint"] in policy["allowedEndpoints"] for item in profiles))
        _require(all(item["residency"] in policy["allowedResidency"] for item in profiles))
    except Exception:
        raise ModelProviderError("Model endpoint policy denied the configuration") from None
    if config.judge:
        used = {config.agent["model"], config.synthesis["model"]}
        _configuration(config.judge["model"] not in used, "Invalid independent judge configuration")


def _check_shape(value: Any) -> str:
    try:
        version = value["version"]
        keys = {"version", "agent", "synthesis", "judge"}
        if version == "0.2.0":
            keys |= {"endpointPolicy", "qualificationFile"}
            path = value["qualificationFile"]
            _require(path is None or isinstance(path, str) and path.startswith("/"))
        _require(version in _PROFILE_VERSIONS)
        _exact(value, keys)
        profiles = [value["agent"], value["synthesis"], value["judge"]]
        _require(all(item is None or item["version"] == version for item in profiles))
        return version
    except Exception:
        raise ModelProviderError("Invalid model provider configuration") from None


def parse_reference_config(value: Any) -> ReferenceConfig:
    version = _check_shape(value)
    config = ReferenceConfig(
        parse_model_profile(value["agent"]),
        parse_model_profile(value["synthesis"]),
        parse_model_profile(value["judge"]) if value["judge"] is not None else None,
        copy.deepcopy(value.get("endpointPolicy")),
        value.get("qualificationFile"),
    )
    _check_roles(config)
    if version == "0.1.0":
        _configuration(
            config.agent["provider"] == config.synthesis["provider"],
            "Invalid production provider configuration",
        )
    else:
        _check_policy(config)
    return config


def read_private_json(path: str, maximum: int = 65_536) -> Any:
    """Read an owner-only regular file without following links."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        _require(stat.S_ISREG(info.st_mode) and not info.st_mode & 0o077 and info.st_uid == os.getuid())
        with os.fdopen(fd, "rb", closefd=False) as source:
            data = source.read(maximum + 1)
        _require(len(data) <= maximum)
        return json.loads(data)
    finally:
        os.close(fd)
