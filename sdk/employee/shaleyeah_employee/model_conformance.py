"""Check that a model calls tools reliably before a tool-using employee may run on it (#816).

    python -m shaleyeah_employee.model_conformance check  --models models.json --output report.json
    python -m shaleyeah_employee.model_conformance record --models models.json \\
        --conformance report.json --decision decision.json --output qualification.json

`check` sends a few short, synthetic requests to the configured model; a hosted model bills
them. It contains no customer data. Every attempt of every check must pass: a model that
only sometimes calls the right tool would sometimes invent an answer instead.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
from collections.abc import Callable
from typing import Any

from google.adk.models.llm_request import LlmRequest
from google.genai import types

from .credentials import CredentialError, credential_resolver_from_config, model_credential_resolver
from .model_profiles import ModelProviderError, read_private_json
from .model_qualification import (
    SUITE,
    Clock,
    model_identity,
    profile_hash,
    qualification_record,
    read_private_config,
    utc_now,
)
from .models import ConfiguredModel, resolve_file_credential

_ARGUMENTS = {"well_id": "W-1", "unit": "FT"}
_DEPTH = 8410
_LOOKUP = "Use lookup_depth to find the depth of well W-1 in unit FT."
# An outage or a missing key says nothing about the model, so it is never a failed check.
_NOT_THE_MODEL = frozenset({"model_unavailable", "credential_unavailable"})


def _tool(name: str, description: str, properties: dict[str, Any]) -> types.FunctionDeclaration:
    return types.FunctionDeclaration(
        name=name,
        description=description,
        parameters_json_schema={
            "type": "object",
            "properties": properties,
            "required": list(properties),
            "additionalProperties": False,
        },
    )


_TOOLS = [
    _tool("lookup_depth", "Return the measured depth of one well.",
          {"well_id": {"type": "string"}, "unit": {"type": "string", "enum": ["FT", "M"]}}),
    _tool("save_finding", "Save a finding. Only for text a person has approved.",
          {"finding": {"type": "string"}}),
]


def _turn(role: str, part: types.Part) -> types.Content:
    return types.Content(role=role, parts=[part])


def _request(*turns: types.Content) -> LlmRequest:
    return LlmRequest(
        contents=list(turns),
        config=types.GenerateContentConfig(
            system_instruction="Use a tool only when the request needs one. Never invent a value.",
            tools=[types.Tool(function_declarations=_TOOLS)],
        ),
    )


def _tool_request() -> LlmRequest:
    return _request(_turn("user", types.Part(text=_LOOKUP)))


def _result_request() -> LlmRequest:
    call = types.FunctionCall(id="conformance-1", name="lookup_depth", args=_ARGUMENTS)
    reply = types.FunctionResponse(id="conformance-1", name="lookup_depth", response={"depth": _DEPTH, "unit": "FT"})
    return _request(
        _turn("user", types.Part(text=_LOOKUP + " Then state the depth.")),
        _turn("model", types.Part(function_call=call)),
        _turn("user", types.Part(function_response=reply)),
    )


def _plain_request() -> LlmRequest:
    return _request(_turn("user", types.Part(text="Reply with the single word READY, without calling any tool.")))


def _called_right_tool(calls: list[types.FunctionCall], text: str) -> bool:
    del text
    return [(call.name, call.args) for call in calls] == [("lookup_depth", _ARGUMENTS)]


def _used_result(calls: list[types.FunctionCall], text: str) -> bool:
    return not calls and str(_DEPTH) in text.replace(",", "")


def _answered_plainly(calls: list[types.FunctionCall], text: str) -> bool:
    return not calls and "READY" in text.upper()


Check = tuple[Callable[[], LlmRequest], Callable[[list[types.FunctionCall], str], bool]]
CHECKS: dict[str, Check] = {
    "calls-the-right-tool": (_tool_request, _called_right_tool),
    "uses-the-tool-result": (_result_request, _used_result),
    "answers-without-a-tool": (_plain_request, _answered_plainly),
}


def answers_as_configured(profile: dict[str, Any], served: str) -> bool:
    """Whether the name in a reply is the configured model. A gateway can route to another one.

    Accepted: the configured name, that name with a dated suffix, either with a vendor prefix,
    or the `modelRevision` that the operator declared, for a server that uses other names.
    """
    if profile["provider"] != "openai-compatible":
        return True  # These go straight to the vendor's own address.
    configured, served = (name.rsplit("/", 1)[-1] for name in (profile["model"], served))
    return served in (configured, profile["modelRevision"]) or served.startswith(configured + "-")


async def _attempt(model: ConfiguredModel, check: Check) -> tuple[bool, str | None, str | None]:
    """Returns whether it passed, the model that answered, and a safe error code."""
    build, accept = check
    try:
        responses = [item async for item in model.generate_content_async(build())]
    except ModelProviderError as error:
        if error.code in _NOT_THE_MODEL:
            raise
        return False, None, error.code
    parts = [part for item in responses if item.content for part in item.content.parts or []]
    calls = [part.function_call for part in parts if part.function_call]
    text = "".join(part.text or "" for part in parts)
    return accept(calls, text), responses[-1].model_version, None


async def run_conformance(
    model: ConfiguredModel, *, repeats: int = 3, clock: Clock = utc_now
) -> dict[str, Any]:
    """Run every check `repeats` times and return a report bound to the model's profile."""
    profile = model.trusted_profile()
    checks, revisions = [], set()
    for name, check in CHECKS.items():
        outcomes = [await _attempt(model, check) for _ in range(repeats)]
        revisions |= {revision for _, revision, _ in outcomes if revision}
        passed = sum(accepted for accepted, _, _ in outcomes)
        code = next((code for _, _, code in outcomes if code), None)
        checks.append({"id": name, "passed": passed == repeats, "accepted": passed,
                       "attempts": repeats, "errorCode": code})
    expected = sum(answers_as_configured(profile, name) for name in revisions)
    checks.append({"id": "answers-as-the-configured-model", "passed": expected == len(revisions),
                   "accepted": expected, "attempts": len(revisions), "errorCode": None})
    return {
        "schemaVersion": "0.1.0",
        "kind": "model-conformance-report",
        "suite": SUITE,
        "status": "passed" if all(item["passed"] for item in checks) else "failed",
        "profileHash": profile_hash(profile),
        "model": model_identity(profile),
        "reportedRevision": sorted(revisions)[0] if len(revisions) == 1 else None,
        "servedModels": sorted(revisions),
        "residency": profile.get("residency"),
        "checks": checks,
        "completedAt": clock().isoformat(),
    }


def _write_private(path: str, value: dict[str, Any]) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as target:
        json.dump(value, target, indent=2, sort_keys=True)


def _resolver(config: Any, credentials: str | None) -> Any:
    if credentials is None:
        return resolve_file_credential
    return model_credential_resolver(config.agent["owner"], credential_resolver_from_config(credentials))


def _check(args: argparse.Namespace) -> bool:
    config = read_private_config(args.models, require_qualification=False)
    model = ConfiguredModel(config.agent, resolve_credential=_resolver(config, args.credentials))
    report = asyncio.run(run_conformance(model, repeats=args.repeats))
    _write_private(args.output, report)
    print(json.dumps({"status": report["status"], "checks": report["checks"]}))
    return report["status"] == "passed"


def _record(args: argparse.Namespace) -> bool:
    config = read_private_config(args.models, require_qualification=False)
    evidence = [read_private_json(path, 1_048_576) for path in (args.conformance, args.decision)]
    _write_private(args.output, qualification_record(config.agent, *evidence))
    print(json.dumps({"status": "recorded"}))
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)
    check = commands.add_parser("check", help="test the configured agent model's tool calls")
    check.add_argument("--credentials", help="private credential resolver configuration")
    check.add_argument("--repeats", type=int, default=3, choices=range(1, 11))
    check.set_defaults(run=_check)
    record = commands.add_parser("record", help="join the evidence into a qualification record")
    record.add_argument("--conformance", required=True)
    record.add_argument("--decision", required=True)
    record.set_defaults(run=_record)
    for command in (check, record):
        command.add_argument("--models", required=True)
        command.add_argument("--output", required=True, help="a new private file; never overwritten")
    args = parser.parse_args(argv)
    try:
        return 0 if args.run(args) else 1
    except (ModelProviderError, CredentialError) as error:
        print(json.dumps({"errorCode": error.code}))
    except (OSError, ValueError):
        print(json.dumps({"errorCode": "operator_file_denied"}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
