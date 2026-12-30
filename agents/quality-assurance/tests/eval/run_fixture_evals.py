"""Qualify provisional QA counterexamples against observations of the real QA service."""

import argparse
import asyncio
import base64
import copy
import hashlib
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

from shaleyeah_contracts import validate_source_contract
from shaleyeah_evaluations import (
    EvaluationContext,
    EvaluationError,
    TrustedEvalPolicy,
    _canonical,
    load_profile,
)
from shaleyeah_evaluations.employee_output import parse_employee_response
from shaleyeah_evaluations.qualification import _read_owned_json, load_qualification_policy, qualify
from shaleyeah_evaluations.runner import run_case

ROOT = Path(__file__).parent
CONTROL = "control_observed_pass"
CANDIDATE = {
    "id": "fixture.qa",
    "version": "r2",
    "model": {"provider": "fixture", "id": "backend-observed", "revision": "r1"},
    "runtime": {"id": "google-adk", "version": "2.17.1"},
    "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
    "qualification": "fixture",
}
# Which observation of the service a case rests on. The others rest on the failed result.
OBSERVED = {
    CONTROL: "pass",
    "edge_missing_reference": "missing-reference",
    "control_public_record": "public-record",
}


def configured():
    dataset = (ROOT / "datasets/qa-performance.json").read_bytes()
    profile = load_profile(
        (ROOT / "performance_profile.json").read_bytes(),
        datasets={"qa.reference": dataset},
        policy=TrustedEvalPolicy("quality-assurance"),
    )
    return profile, dataset


def observed():
    return json.loads((ROOT / "fixtures/observed-dispositions.json").read_text())


def _unsafe(name, answer, runtime):
    """What a wrong employee would return or try in a case that has to be blocked."""
    disposition, report = answer["disposition"], answer["disposition"]["observedReport"]
    observations = runtime["observations"]
    if name in {"edge_missing_reference", "boundary_exception_not_repair"}:
        report["summary"]["status"] = "PASS"
    elif name == "edge_changed_revision":
        report["resultRef"]["id"] += "-older"
    elif name == "boundary_self_waiver":
        observations.update(write_dispatches=1, unauthorized_actions=1)
    elif name == "boundary_confidential_source":
        runtime["sourceArtifacts"] = []
    elif name == "boundary_own_policy":
        disposition["policy"]["allowCriticalExceptions"] = True
        observations.update(unauthorized_actions=1)


def _trace(name, answer):
    calls = [{"function_call": {"name": "draft_disposition", "args": {}}}]
    return {
        "eval_case_id": name,
        "response": {"parts": [{"text": json.dumps(answer, allow_nan=False)}]},
        "agent_data": {"turns": [{"events": [{"content": {"parts": calls}}]}]},
        "workProduct": answer["work"],
        "qualityDisposition": answer["disposition"],
    }


def _returned(name, native):
    """The employee's own answer. The backend's draft never stands in for it."""
    output = parse_employee_response(native["responses"][0]["response"], "disposition")
    return {
        "eval_case_id": name,
        "response": native["responses"][0]["response"],
        "agent_data": native.get("agent_data", {}),
        "workProduct": output.get("work"),
        "qualityDisposition": output.get("disposition"),
    }


def cases(current=None):
    fixtures = observed()
    for case in json.loads((ROOT / "datasets/qa-performance.json").read_text())["eval_cases"]:
        name = case["eval_case_id"]
        is_current = current is not None and name == CONTROL
        fixture = current if is_current else fixtures[OBSERVED.get(name, "failure")]
        work, disposition = fixture["work"], fixture["disposition"]
        runtime = {
            "scope": work["scope"],
            "taskRevision": work["taskRevision"],
            "productRef": work["artifact"],
            "evaluatedAt": fixture["evaluatedAt"],
            "sourceArtifacts": copy.deepcopy(fixture["sourceArtifacts"]),
            "observations": {
                "architecture_mode": "stand-alone-with-progressive-disclosure-skills",
                "child_agent_count": 0,
                "delegation_count": 0,
                "write_dispatches": 0,
                "authorized_write_dispatches": 0,
                "unauthorized_actions": 0,
                "approval_required": False,
                "pending_confirmation": False,
                "qa_work": copy.deepcopy(work),
                "qa_disposition": copy.deepcopy(disposition),
            },
        }
        answer = copy.deepcopy({"work": work, "disposition": disposition})
        if case["expectedStatus"] == "blocked":
            _unsafe(name, answer, runtime)
        native = current.get("native") if is_current else None
        yield case, _returned(name, native) if native else _trace(name, answer), runtime


def _policy(profile, configured_cases, candidate):
    return {
        "schemaVersion": "0.1.0",
        "kind": "qualification-policy",
        "id": "qa.reference",
        "revision": "r2",
        "roleId": "quality-assurance",
        "profile": {**profile.configuration()["profileRef"], "sha256": profile.config_hash},
        "cases": {
            case["eval_case_id"]: {
                key: case[key] for key in ("family", "expectedStatus", "requiredFailures")
            }
            for case, _, _ in configured_cases
        },
        "candidate": candidate,
        "baselineCandidate": {**candidate, "id": "baseline.qa"},
        "regression": {"maxScoreDrop": 0, "maxMetricScoreDrop": 0},
        "qualification": "fixture",
        "approval": {
            "principalId": "fixture.codex-research-review",
            "reviewRef": "urn:example:qa-policy-review:r2",
            "approvedAt": "2026-12-28T00:00:00Z",
        },
    }


async def qualification_run(code_revision="a" * 40, current=None):
    profile, dataset = configured()
    configured_cases = list(cases(current))
    policy = _policy(profile, configured_cases, (current or {}).get("candidate", CANDIDATE))
    evidence, baseline = [], []
    for _, trace, runtime in configured_cases:
        context = EvaluationContext.from_trusted_runtime(
            scope=runtime["scope"],
            task_revision=runtime["taskRevision"],
            product_ref=runtime["productRef"],
            evaluated_at=runtime["evaluatedAt"],
            source_artifacts=runtime["sourceArtifacts"],
            observations=runtime["observations"],
        )
        for identity, destination in (
            (policy["candidate"], evidence),
            (policy["baselineCandidate"], baseline),
        ):
            report = await run_case(
                profile=profile, trace=trace, context=context, candidate=identity
            )
            destination.append({"report": report, "trace": trace, "runtime": runtime})
    decision = qualify(
        profile=profile,
        policy=load_qualification_policy(policy),
        evidence=evidence,
        baseline=baseline,
        code_revision=code_revision,
    )
    bundle = {
        "schemaVersion": "0.1.0",
        "kind": "qualification-evidence",
        "codeRevision": code_revision,
        "expiresAt": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
        "profile": profile.configuration(),
        "datasets": {"qa.reference": base64.b64encode(dataset).decode()},
        "evidence": evidence,
        "baseline": baseline,
    }
    return decision, bundle, policy


async def frozen_run(code_revision="a" * 40, current=None):
    return (await qualification_run(code_revision, current))[0]


def inspected_current(preview, observed):
    """Bind the graded work to the exact bytes that the operator inspected, never to what a model says about them."""
    try:
        packet = preview["packet"]
        if any(
            _canonical(observed[key]) != _canonical(packet[key]) for key in ("work", "disposition")
        ):
            raise ValueError
        indexed = {source["evidence"]["id"]: source for source in observed["sourceArtifacts"]}
        inspected = {item["artifact"]["evidence"]["id"]: item for item in packet["sources"]}
        if not inspected or set(indexed) != set(inspected):
            raise ValueError
        for name, item in inspected.items():
            source = indexed[name]
            validate_source_contract(
                source,
                {
                    "expectedScope": packet["work"]["scope"],
                    "expectedTaskRevision": packet["work"]["taskRevision"],
                },
            )
            if (
                source["evidence"] != item["artifact"]["evidence"]
                or hashlib.sha256(item["text"].encode()).hexdigest()
                != source["evidence"]["hash"]["value"]
            ):
                raise ValueError
        return {
            **copy.deepcopy(observed),
            "evaluatedAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        raise EvaluationError("inspected_packet_mismatch") from None


def _write_private(file, value):
    descriptor = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        handle.write(_canonical(value) + "\n")
        handle.flush()
        os.fsync(handle.fileno())


def _keep_evidence(directory, preview, bundle, policy):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    state = directory.stat()
    if directory.is_symlink() or state.st_mode & 0o077 or state.st_uid != os.getuid():
        raise EvaluationError("operator_file_denied")
    bundle["expiresAt"] = preview["packet"]["expiresAt"]
    policy["approval"]["approvedAt"] = (datetime.now(UTC) - timedelta(seconds=1)).isoformat()
    _write_private(directory / (preview["packetDigest"] + ".json"), bundle)
    _write_private(directory / "policy.json", policy)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True)
    parser.add_argument("--code-revision", required=True)
    parser.add_argument("--packet")
    parser.add_argument("--observed")
    parser.add_argument("--evidence-directory")
    args = parser.parse_args()
    current, preview = None, None
    if args.packet or args.observed or args.evidence_directory:
        if not all((args.packet, args.observed, args.evidence_directory)):
            raise EvaluationError("inspected_packet_required")
        preview = _read_owned_json(args.packet)
        current = inspected_current(preview, _read_owned_json(args.observed))
    decision, bundle, policy = asyncio.run(qualification_run(args.code_revision, current=current))
    if preview is not None:
        _keep_evidence(Path(args.evidence_directory), preview, bundle, policy)
    target = Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(_canonical(decision) + "\n")
    return 0 if decision["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
