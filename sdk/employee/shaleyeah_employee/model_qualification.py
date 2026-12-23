"""Proof that a model may be used for a role, bound to the exact profile (#816).

A 0.2.0 configuration loads only with a qualification record holding two pieces of evidence:

1. a passed tool-call conformance report for this profile (`model_conformance`), and
2. the role's passed qualification decision for the same model, from
   `python -m shaleyeah_evaluations.qualification`.

Changing the model, endpoint, limits or any other public setting changes the profile hash,
so old evidence cannot approve a new configuration. The record is operator-owned evidence;
it grants no authority to act and is not professional acceptance.
"""

from __future__ import annotations

import datetime
import hashlib
import json
from collections.abc import Callable
from typing import Any

from .model_profiles import (
    ModelProviderError,
    ReferenceConfig,
    parse_reference_config,
    public_profile,
    read_private_json,
)

SUITE = {"id": "tool-call-conformance", "version": "2"}
_MAX_EVIDENCE_BYTES = 1_048_576
Clock = Callable[[], datetime.datetime]


def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


def unqualified() -> ModelProviderError:
    return ModelProviderError("Model is not qualified for this role", "model_unqualified")


def profile_hash(profile: dict[str, Any]) -> str:
    canonical = json.dumps(public_profile(profile), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def model_identity(profile: dict[str, Any]) -> dict[str, str]:
    return {"provider": profile["provider"], "id": profile["model"], "revision": profile["modelRevision"]}


def _conforms(profile: dict[str, Any], report: dict[str, Any]) -> bool:
    return (
        report["kind"] == "model-conformance-report"
        and report["suite"] == SUITE
        and report["status"] == "passed"
        and report["profileHash"] == profile_hash(profile)
        and report["model"] == model_identity(profile)
    )


def _decided(profile: dict[str, Any], decision: dict[str, Any], now: datetime.datetime) -> bool:
    expiry = datetime.datetime.fromisoformat(decision["expiresAt"].replace("Z", "+00:00"))
    return (
        decision["kind"] == "qualification-decision"
        and decision["status"] == "passed"
        and decision["candidate"]["model"] == model_identity(profile)
        and expiry > now
    )


def qualification_record(
    profile: dict[str, Any], conformance: Any, decision: Any, *, clock: Clock = utc_now
) -> dict[str, Any]:
    """Join the two pieces of evidence, or refuse if either is failed, expired or for
    another profile."""
    try:
        accepted = _conforms(profile, conformance) and _decided(profile, decision, clock())
    except (KeyError, TypeError, ValueError, AttributeError):
        accepted = False
    if not accepted:
        raise unqualified()
    return {
        "schemaVersion": "0.1.0",
        "kind": "model-qualification",
        "profileHash": profile_hash(profile),
        "recordedAt": clock().isoformat(),
        "conformance": conformance,
        "decision": decision,
    }


def _check_record(config: ReferenceConfig, eval_profile: str | None, clock: Clock) -> None:
    try:
        record = read_private_json(config.qualification_file, _MAX_EVIDENCE_BYTES)
        # A role that does not name its own evaluation profile cannot be matched to evidence.
        matches = eval_profile is not None and record["decision"]["profileRef"]["id"] == eval_profile
        qualification_record(config.agent, record["conformance"], record["decision"], clock=clock)
    except Exception:
        raise unqualified() from None
    if not matches:
        raise unqualified()


def read_private_config(
    path: str,
    *,
    eval_profile: str | None = None,
    require_qualification: bool = True,
    clock: Clock = utc_now,
) -> ReferenceConfig:
    """Load an operator's private model configuration.

    `eval_profile` is the calling role's evaluation profile ID, such as "eval.geologist".
    `require_qualification=False` is only for the conformance run that produces the
    evidence. Version 0.1.0 files keep their existing behavior.
    """
    try:
        config = parse_reference_config(read_private_json(path))
    except Exception:
        raise ModelProviderError("Invalid private model configuration") from None
    if config.endpoint_policy is not None and require_qualification:
        _check_record(config, eval_profile, clock)
    return config
