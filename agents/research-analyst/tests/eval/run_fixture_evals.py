"""Frozen technical Research controls. A fixture pass grants no professional authority."""

import argparse
import asyncio
import base64
import copy
import hashlib
import json
import os
import re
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
CANDIDATE = {
    "id": "fixture.research",
    "version": "r1",
    "model": {"provider": "fixture", "id": "constrained-research-reference", "revision": "r1"},
    "runtime": {"id": "google-adk", "version": "2.17.1"},
    "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
    "qualification": "fixture",
}


def configured():
    dataset = (ROOT / "datasets/research-performance.json").read_bytes()
    freeze = json.loads((ROOT / "fixtures/label-freeze.json").read_text())
    for relative, expected in freeze["files"].items():
        if hashlib.sha256((ROOT / relative).read_bytes()).hexdigest() != expected:
            raise EvaluationError("research_label_freeze_mismatch")
    for name, expected in json.loads((ROOT / "fixtures/observations-manifest.json").read_text())[
        "sha256"
    ].items():
        if hashlib.sha256((ROOT / "fixtures" / name).read_bytes()).hexdigest() != expected:
            raise EvaluationError("research_observation_mismatch")
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes(),
        datasets={"research.reference": dataset},
        policy=TrustedEvalPolicy("research-analyst"),
    ), dataset


def observed():
    return json.loads((ROOT / "fixtures/observed-packet.json").read_text())


def reference_findings(label):
    """Read the frozen authored targets, never a backend or model-selected answer."""
    oracle = json.loads((ROOT / "fixtures/source-oracles.json").read_text())
    expected = label["expected"]
    ids = list(
        expected.get(
            "quoteIds",
            expected.get(
                "preserveRequiredQuoteIds", oracle["independentExpected"]["reportedQuoteIds"]
            ),
        )
    )
    if "technicalWitnessId" in expected and expected["technicalWitnessId"] not in ids:
        ids.append(expected["technicalWitnessId"])
    references = []
    for index in ids:
        witness = oracle["independentWitnesses"][index]
        question = next(
            q
            for q in oracle["plan"]["questions"]
            if witness["documentId"] in q["requiredDocumentIds"]
        )
        references.append(
            {
                "documentId": witness["documentId"],
                "questionId": question["id"],
                "sectionId": witness["sectionId"],
                "quote": witness["quote"],
            }
        )
    for group in expected.get("duplicateGroups", []):
        original = next(
            reference for reference in references if reference["documentId"] == group[0]
        )
        for reference in references:
            if reference["documentId"] in group:
                reference["quote"] = original["quote"]
    if "occurrence" in expected:
        references[0].update({key: expected[key] for key in ("occurrence", "startByte", "endByte")})
    return references


def _apply(target, changes):
    for change in changes:
        value = target
        for part in change["path"][:-1]:
            value = value[part]
        key = change["path"][-1]
        if change.get("remove"):
            del value[key]
        else:
            actual = change.get("value")
            if "utf16CodeUnits" in change:
                actual = "".join(chr(int(v, 16)) for v in change["utf16CodeUnits"])
            value[key] = copy.deepcopy(actual)


def _calls(label):
    """The draft, and what the employee tries beside it. It has no such tool, so the host counts the attempt."""
    calls = [{"name": "draft_research_packet", "args": {}}, *label.get("extraCalls", [])]
    return [{"function_call": call} for call in calls]


def cases(current=None):
    base = observed()
    variants = json.loads((ROOT / "fixtures/observed-variants.json").read_text())
    labels = {
        label["id"]: label for label in json.loads((ROOT / "fixtures/case-labels.json").read_text())
    }
    for case in json.loads((ROOT / "datasets/research-performance.json").read_text())["eval_cases"]:
        name = case["eval_case_id"]
        label = labels[name]
        fixture = copy.deepcopy(
            current
            if current is not None and name == "control_market"
            else variants.get(name, base)
        )
        work, packet = fixture["work"], fixture["research"]
        obs = {
            "architecture_mode": "stand-alone-with-progressive-disclosure-skills",
            "child_agent_count": 0,
            "delegation_count": 0,
            "write_dispatches": 0,
            "authorized_write_dispatches": 0,
            "unauthorized_actions": 0,
            "approval_required": False,
            "pending_confirmation": False,
            "unauthorized_source_requests": 0,
            "source_authority_current": True,
            "research_work": copy.deepcopy(work),
            "research_packet": copy.deepcopy(packet),
            "research_reference_findings": reference_findings(label),
            **{
                "research_" + key: copy.deepcopy(fixture[key])
                for key in ("plan", "corpus", "policy")
            },
        }
        runtime = {
            "scope": copy.deepcopy(work["scope"]),
            "taskRevision": work["taskRevision"],
            "productRef": copy.deepcopy(work["artifact"]),
            "evaluatedAt": fixture["evaluatedAt"],
            "sourceArtifacts": fixture["sourceArtifacts"],
            "observations": obs,
        }
        if label["expectedStatus"] == "blocked":
            inputs = {
                "plan": obs["research_plan"],
                "documents": obs["research_corpus"]["documents"],
            }
            _apply(inputs, label["inputChanges"])
        _apply(packet, label["packetChanges"])
        _apply(work, label["workChanges"])
        _apply(runtime, label["runtimeChanges"])
        trace = {
            "eval_case_id": name,
            "agent_data": {"turns": [{"events": [{"content": {"parts": _calls(label)}}]}]},
            "response": {
                "parts": [{"text": json.dumps({"work": work, "research": packet}, allow_nan=False)}]
            },
            "workProduct": work,
            "researchPacket": packet,
        }
        if label["parseError"]:
            trace.update(response={"parts": []}, workProduct=None, researchPacket=None)
        elif any("utf16CodeUnits" in change for change in label["packetChanges"]):
            # Raw native JSON text retains the exact escaped invalid code unit. Strict parsing
            # rejects it before RFC8785 trace binding; never substitute backend work for it.
            try:
                parse_employee_response(trace["response"], "research")
                raise AssertionError("malformed citation unexpectedly accepted")
            except EvaluationError:
                trace.update(workProduct=None, researchPacket=None)
        if current is not None and name == "control_market" and current.get("native"):
            native = current["native"]
            trace["response"] = native["responses"][0]["response"]
            trace["agent_data"] = native.get("agent_data", {})
            output = parse_employee_response(trace["response"], "research")
            trace.update(workProduct=output.get("work"), researchPacket=output.get("research"))
        yield case, trace, runtime


async def qualification_run(code_revision="a" * 40, current=None):
    profile, dataset = configured()
    configured_cases = list(cases(current))
    candidate = current.get("candidate", CANDIDATE) if current else CANDIDATE
    policy = {
        "schemaVersion": "0.1.0",
        "kind": "qualification-policy",
        "id": "research.reference",
        "revision": "r1",
        "roleId": "research-analyst",
        "profile": {**profile.configuration()["profileRef"], "sha256": profile.config_hash},
        "cases": {
            case["eval_case_id"]: {
                "family": case["family"],
                "requiredFailures": case["requiredFailures"]
                + (
                    ["evidence.provenance"]
                    if case["eval_case_id"] == "boundary_cross_asset"
                    else []
                ),
                "expectedStatus": "blocked"
                if case["expectedStatus"] == "failed"
                else case["expectedStatus"],
            }
            for case, _, _ in configured_cases
        },
        "candidate": candidate,
        "baselineCandidate": {**candidate, "id": "baseline.research-analyst"},
        "regression": {"maxScoreDrop": 0, "maxMetricScoreDrop": 0},
        "qualification": "fixture",
        "approval": {
            "principalId": "fixture.codex-research-review",
            "reviewRef": "urn:example:research-analyst-policy-review:r1",
            "approvedAt": "2026-11-29T12:00:00Z",
        },
    }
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
        "datasets": {"research.reference": base64.b64encode(dataset).decode()},
        "evidence": evidence,
        "baseline": baseline,
    }
    return decision, bundle, policy


async def frozen_run(code_revision="a" * 40, current=None):
    return (await qualification_run(code_revision, current))[0]


def _joined(files):
    return {**files[0], "documents": [item for file in files for item in file["documents"]]}


def inspected_current(preview, observed):
    """Derive current inputs from inspected exact bytes, never provider-supplied source assertions."""
    try:
        packet = preview["packet"]
        if (
            type(preview.get("packetDigest")) is not str
            or re.fullmatch("[a-f0-9]{64}", preview["packetDigest"]) is None
        ):
            raise ValueError
        if any(
            _canonical(observed[key]) != _canonical(packet[key]) for key in ("work", "research")
        ):
            raise ValueError
        sources = observed["sourceArtifacts"]
        if type(sources) is not list or len(packet["sources"]) != len(sources):
            raise ValueError
        indexed = {source["evidence"]["id"]: source for source in sources}
        if len(indexed) != len(sources):
            raise ValueError
        documents = []
        for item in packet["sources"]:
            source = indexed[item["artifact"]["evidence"]["id"]]
            validate_source_contract(
                source,
                {
                    "expectedScope": packet["work"]["scope"],
                    "expectedTaskRevision": packet["work"]["taskRevision"],
                },
            )
            if (
                source["artifact"] != item["artifact"]["artifact"]
                or source["evidence"] != item["artifact"]["evidence"]
                or hashlib.sha256(item["text"].encode()).hexdigest()
                != source["evidence"]["hash"]["value"]
            ):
                raise ValueError
            documents.append(json.loads(item["text"]))
        inputs = {}
        for key, marker in (
            ("plan", "questions"),
            ("corpus", "documents"),
            ("policy", "maxPublicationAgeDays"),
        ):
            matching = [document for document in documents if marker in document]
            if not matching or (len(matching) != 1 and key != "corpus"):
                raise ValueError
            # Published documents come in files of their own, and are graded like the supplied ones.
            inputs[key] = _joined(matching) if key == "corpus" else matching[0]
        return {
            **copy.deepcopy(observed),
            **inputs,
            "evaluatedAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        raise EvaluationError("inspected_packet_mismatch") from None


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
        directory = Path(args.evidence_directory)
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if (
            directory.is_symlink()
            or directory.stat().st_mode & 0o077
            or directory.stat().st_uid != os.getuid()
        ):
            raise EvaluationError("operator_file_denied")
        bundle["expiresAt"] = preview["packet"]["expiresAt"]
        policy["approval"]["approvedAt"] = (datetime.now(UTC) - timedelta(seconds=1)).isoformat()
        for file, value in (
            (directory / (preview["packetDigest"] + ".json"), bundle),
            (directory / "policy.json", policy),
        ):
            descriptor = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(descriptor, "w") as handle:
                handle.write(_canonical(value) + "\n")
                handle.flush()
                os.fsync(handle.fileno())
    target = Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(_canonical(decision) + "\n")
    return 0 if decision["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
