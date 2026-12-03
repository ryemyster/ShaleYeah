"""Bind the finite mandatory composition matrix to executed adapter evidence.

This admits existing test outcomes and installed observations. It is not a job
quality evaluator, an employee runtime, or evidence of professional acceptance.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from xml.etree import ElementTree

from shaleyeah_contracts import validate_contract

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "scripts/qualification-composition-cases.json").read_text())
SPEC = json.loads((ROOT / "contracts/fixtures/composition-conformance.json").read_text())
REQUIRED = {
    row["id"]: [item for item in row["compositions"] if item != "C6"]
    for row in SPEC["adapterScenarios"]
    if any(item != "C6" for item in row["compositions"])
}
REPAIRS = {
    757: "2e8ff293691dd390fa7229fcc93c5a53eb4046c5",
    754: "f4129e34ba7a00d4e807e5c571ff25c9fc9cd7b5",
    800: "0be79db4fef6aa9e4d0dbbfbe36d7d44575f4d12",
}


def build_compositions(directory, *, code_revision, run_id, run_attempt):
    directory = Path(directory)
    problems = []
    suites = {}
    hashes = {}
    if set(MANIFEST["scenarios"]) != set(REQUIRED) or len(REQUIRED) != 27:
        raise ValueError("composition_manifest_spec_mismatch")
    if not re.fullmatch(r"[a-f0-9]{40}", code_revision) or not all(
        type(value) is int and value > 0 for value in (run_id, run_attempt)
    ):
        problems.append("invalid_execution_identity")
    for suite, filename in MANIFEST["suites"].items():
        try:
            file = directory / filename
            if file.is_symlink() or not file.is_file() or file.stat().st_size > 8_000_000:
                raise ValueError("invalid_evidence_file")
            content = file.read_bytes()
            hashes[suite] = hashlib.sha256(content).hexdigest()
            if filename.endswith(".xml"):
                if b"<!DOCTYPE" in content:
                    raise ValueError("invalid_evidence_xml")
                cases = list(ElementTree.fromstring(content).iter("testcase"))
                if not cases:
                    raise ValueError("empty_execution_report")
                suites[suite] = cases
                if any(
                    case.find("failure") is not None or case.find("error") is not None
                    for case in cases
                ):
                    problems.append(f"failed_execution:{suite}")
            else:
                suites[suite] = json.loads(content)
        except (OSError, ValueError, ElementTree.ParseError):
            problems.append(f"unavailable_execution:{suite}")
    expected_hash = hashlib.sha256(
        (ROOT / "servers/geowiz/tests/sample-files/sample.las").read_bytes()
    ).hexdigest()
    valid_observations = {}
    for name, composition in (("external", "C3"), ("replacement", "C2"), ("standalone", "C4")):
        value = suites.get(name)
        valid = (
            type(value) is dict
            and value.get("status") == "passed"
            and value.get("composition") == composition
            and value.get("sourceSha256") == expected_hash
        )
        if valid and name == "external":
            try:
                validate_contract(value["work"])
                valid = (
                    value.get("adkInstalled") is False
                    and value.get("pending", {}).get("state") == "awaiting-review"
                    and value.get("outcome", {}).get("stored") is True
                    and value["work"]["evidence"][0]["hash"]["value"] == expected_hash
                )
            except (ValueError, KeyError, IndexError, TypeError):
                valid = False
        elif valid and name == "replacement":
            valid = (
                value.get("mcpTransportMocked") is False
                and value.get("missingCapability") == "missing_tool"
            )
        elif valid:
            valid = (
                value.get("mcpTransportMocked") is False
                and value.get("pairedServiceRunning") is False
                and value.get("absentDependency") == "authentication_required"
            )
        valid_observations[name] = valid
        if not valid:
            problems.append(f"unqualified_installed_composition:{composition}")
    http = suites.get("http", {})
    valid_observations["http"] = (
        type(http) is dict
        and http.get("kind") == "shaleyeah.installed-http/v1"
        and http.get("unit") == "geologist"
        and http.get("status") == "passed"
        and http.get("codeRevision") == code_revision
        and http.get("runId") == run_id
        and http.get("runAttempt") == run_attempt
        and http.get("qualification") == "fixture"
        and http.get("professionalAcceptance") is False
        and http.get("transport") == {"mode": "http", "protocol": "2026-07-28", "mocked": False}
    )
    if not valid_observations["http"]:
        problems.append("unqualified_installed_http")
    rows = []
    for scenario, compositions in REQUIRED.items():
        evidence = []
        failures = []
        for suite, name in MANIFEST["scenarios"][scenario]:
            actual = suites.get(suite)
            if MANIFEST["suites"][suite].endswith(".xml"):
                matches = [
                    case
                    for case in actual or []
                    if case.get("name") == name or case.get("name", "").startswith(name + "[")
                ]
                passed = bool(matches) and all(
                    not any(case.find(tag) is not None for tag in ("failure", "error", "skipped"))
                    for case in matches
                )
            else:
                passed = valid_observations.get(suite, False)
            if passed:
                evidence.append(
                    {"file": MANIFEST["suites"][suite], "sha256": hashes[suite], "test": name}
                )
            else:
                failures.append(f"missing_or_failed_case:{suite}:{name}")
        rows.append(
            {
                "id": scenario,
                "compositions": compositions,
                "status": "passed" if not failures else "failed",
                "evidence": evidence,
                "failures": failures,
            }
        )
    return {
        "kind": "shaleyeah.compositions/v1",
        "codeRevision": code_revision,
        "runId": run_id,
        "runAttempt": run_attempt,
        "status": "passed"
        if not problems and all(row["status"] == "passed" for row in rows)
        else "blocked",
        "qualification": "fixture",
        "professionalAcceptance": False,
        "protocol": "2026-07-28",
        "scenarios": rows,
        "problems": problems,
        "sourceFixtureSha256": expected_hash,
        "manifestVersion": MANIFEST["version"],
        "manifestSha256": hashlib.sha256(
            (ROOT / "scripts/qualification-composition-cases.json").read_bytes()
        ).hexdigest(),
        "specificationSha256": hashlib.sha256(
            (ROOT / "contracts/fixtures/composition-conformance.json").read_bytes()
        ).hexdigest(),
        "limits": [
            "Bounded fixture compositions and shared adapter controls; no named external product or professional certification.",
            "C2 is the explicitly mapped read-only quality task; missing review capability fails before dispatch.",
            "C3 uses installed contracts/client without ADK, with literal source-backed work and protected review continuation.",
            "Cancellation orderings use a serialized external fixture plus actual client/backend cancellation and transaction controls.",
            "C4 is scoped input-only work with the paired service stopped; domain-tool access is explicitly blocked.",
            "Historical initialization/session wording is superseded by the accepted 2026-07-28 self-contained profile.",
            "C6 coordination, live providers, deployment and human MVP acceptance remain separately staged.",
        ],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", required=True, type=Path)
    parser.add_argument("--bundle", required=True, type=Path)
    parser.add_argument("--http-report", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    try:
        subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], cwd=ROOT, check=True)
        for sha in REPAIRS.values():
            subprocess.run(
                ["git", "merge-base", "--is-ancestor", sha, revision],
                cwd=ROOT,
                check=True,
                capture_output=True,
            )
        args.evidence.mkdir(parents=True, exist_ok=True)
        for filename in (
            "external-employee-observation.json",
            "external-mcp-observation.json",
            "standalone-employee-observation.json",
        ):
            shutil.copyfile(args.bundle / "tool/checks" / filename, args.evidence / filename)
        shutil.copyfile(args.http_report, args.evidence / "reference-http-observation.json")
        report = build_compositions(
            args.evidence,
            code_revision=revision,
            run_id=int(os.environ["GITHUB_RUN_ID"]),
            run_attempt=int(os.environ["GITHUB_RUN_ATTEMPT"]),
        )
        report["requiredRepairs"] = [
            {"issue": issue, "mergeSha": sha, "ancestor": True} for issue, sha in REPAIRS.items()
        ]
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        report = {
            "kind": "shaleyeah.compositions/v1",
            "codeRevision": revision,
            "status": "blocked",
            "qualification": "fixture",
            "professionalAcceptance": False,
            "scenarios": [],
            "problems": ["current_execution_or_required_ancestry_unavailable"],
        }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print("Mandatory fixture compositions: " + report["status"])
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
