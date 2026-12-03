"""Composition acceptance needs executed, current evidence rather than a scenario list."""

import copy
import hashlib
import importlib.util
import json
from pathlib import Path
from xml.etree import ElementTree

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location(
    "qualification_compositions", ROOT / "scripts/qualify-compositions.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


@pytest.fixture
def evidence(tmp_path):
    manifest = json.loads((ROOT / "scripts/qualification-composition-cases.json").read_text())
    records = json.loads((ROOT / "servers/geowiz/tests/fixtures/employee-records.json").read_text())
    source_hash = hashlib.sha256(
        (ROOT / "servers/geowiz/tests/sample-files/sample.las").read_bytes()
    ).hexdigest()
    for suite, filename in manifest["suites"].items():
        if not filename.endswith(".xml"):
            continue
        root = ElementTree.Element("testsuites")
        tests = ElementTree.SubElement(root, "testsuite")
        names = {
            name
            for cases in manifest["scenarios"].values()
            for group, name in cases
            if group == suite
        }
        for name in names:
            ElementTree.SubElement(tests, "testcase", name=name, classname="qualified.fixture")
        ElementTree.ElementTree(root).write(tmp_path / filename)
    work = copy.deepcopy(records["work"])
    work["evidence"][0]["hash"]["value"] = source_hash
    for file, value in {
        "external-employee-observation.json": {
            "status": "passed",
            "composition": "C3",
            "adkInstalled": False,
            "sourceSha256": source_hash,
            "work": work,
            "pending": {"state": "awaiting-review"},
            "outcome": {"stored": True},
        },
        "external-mcp-observation.json": {
            "status": "passed",
            "composition": "C2",
            "mcpTransportMocked": False,
            "sourceSha256": source_hash,
            "missingCapability": "missing_tool",
        },
        "standalone-employee-observation.json": {
            "status": "passed",
            "composition": "C4",
            "mcpTransportMocked": False,
            "sourceSha256": source_hash,
            "pairedServiceRunning": False,
            "absentDependency": "authentication_required",
        },
        "reference-http-observation.json": {
            "kind": "shaleyeah.installed-http/v1",
            "unit": "geologist",
            "status": "passed",
            "qualification": "fixture",
            "professionalAcceptance": False,
            "codeRevision": "a" * 40,
            "runId": 123,
            "runAttempt": 2,
            "transport": {"mode": "http", "mocked": False, "protocol": "2026-07-28"},
        },
    }.items():
        (tmp_path / file).write_text(json.dumps(value))
    return tmp_path, manifest


def build(directory):
    return module.build_compositions(directory, code_revision="a" * 40, run_id=123, run_attempt=2)


def test_all_27_applicable_scenarios_bind_actual_reports_and_leave_c6_outside_qualification(
    evidence,
):
    directory, _ = evidence
    report = build(directory)
    assert report["status"] == "passed"
    assert len(report["scenarios"]) == 27
    assert all(row["status"] == "passed" and row["evidence"] for row in report["scenarios"])
    assert not any("C6" in row["compositions"] for row in report["scenarios"])
    assert report["professionalAcceptance"] is False
    assert report["codeRevision"] == "a" * 40


@pytest.mark.parametrize(
    "failure", ["missing", "failed", "skipped", "malformed", "one-parameter-failed"]
)
def test_missing_failed_skipped_or_malformed_execution_cannot_qualify_a_specified_scenario(
    evidence, failure
):
    directory, manifest = evidence
    filename = manifest["suites"]["client"]
    file = directory / filename
    tree = ElementTree.parse(file)
    case = next(tree.getroot().iter("testcase"))
    if failure == "missing":
        next(tree.getroot().iter("testsuite")).remove(case)
    elif failure == "malformed":
        file.write_text("<invalid")
        assert build(directory)["status"] == "blocked"
        return
    elif failure == "one-parameter-failed":
        name = case.get("name")
        case.set("name", name + "[passing]")
        failed = ElementTree.SubElement(
            next(tree.getroot().iter("testsuite")), "testcase", name=name + "[failing]"
        )
        ElementTree.SubElement(failed, "failure")
    else:
        ElementTree.SubElement(case, "failure" if failure == "failed" else "skipped")
    tree.write(file)
    assert build(directory)["status"] == "blocked"


@pytest.mark.parametrize(
    "failure",
    [
        "missing-external",
        "adk-present",
        "wrong-source",
        "missing-review",
        "mocked-http",
        "stale-run",
        "paired-service-running",
    ],
)
def test_composition_specifications_and_validator_passes_cannot_replace_real_installed_journeys(
    evidence, failure
):
    directory, _ = evidence
    file = directory / "external-employee-observation.json"
    data = json.loads(file.read_text())
    if failure == "missing-external":
        file.unlink()
    elif failure == "adk-present":
        data["adkInstalled"] = True
        file.write_text(json.dumps(data))
    elif failure == "wrong-source":
        data["sourceSha256"] = "b" * 64
        file.write_text(json.dumps(data))
    elif failure == "missing-review":
        data["pending"]["state"] = "completed"
        file.write_text(json.dumps(data))
    else:
        file = directory / (
            "standalone-employee-observation.json"
            if failure == "paired-service-running"
            else "reference-http-observation.json"
        )
        data = json.loads(file.read_text())
        if failure == "mocked-http":
            data["transport"]["mocked"] = True
        elif failure == "stale-run":
            data["runAttempt"] = 1
        else:
            data["pairedServiceRunning"] = True
        file.write_text(json.dumps(data))
    assert build(directory)["status"] == "blocked"
