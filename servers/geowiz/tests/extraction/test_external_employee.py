"""Admission controls for the test-only external employee, using installed contracts."""

import copy
import json
from pathlib import Path

import pytest
from external_employee import FixtureTask, accept_work, admit, execute
from shaleyeah_contracts import ContractValidationError, validate_contract


@pytest.fixture
def records():
    value = json.loads((Path(__file__).parents[1] / "fixtures/employee-records.json").read_text())
    charter = value["charter"]
    authority = {
        "employeeId": charter["employeeId"],
        "customerId": charter["owner"]["customerId"],
        "authorityPolicy": charter["authorityPolicy"],
        "capabilities": charter["capabilities"],
    }
    return value, copy.deepcopy({"scope": value["task"]["scope"], "authority": authority})


def test_external_employee_admits_only_the_trusted_workload_and_does_not_mutate_records(records):
    value, policy = records
    original = copy.deepcopy(value)
    admit(value["charter"], value["task"], policy)
    assert value == original


@pytest.mark.parametrize(
    "mutation",
    [
        "foreign-scope",
        "invented-capability",
        "unsupported-cancel",
        "model-authority",
        "unsupported-version",
    ],
)
def test_external_employee_rejects_incompatible_assignment_before_tool_access(records, mutation):
    value, policy = records
    if mutation == "foreign-scope":
        value["task"]["scope"]["customerId"] = "foreign"
    elif mutation in {"invented-capability", "unsupported-cancel"}:
        value["task"]["requiredCapabilities"] = [
            "capital.commit"
            if mutation == "invented-capability"
            else "workload.cancel_before_effect"
        ]
    elif mutation == "model-authority":
        value["charter"]["capabilities"] = ["capital.commit"]
    else:
        value["task"]["contractVersion"] = "999.0.0"
    with pytest.raises(ContractValidationError):
        admit(value["charter"], value["task"], policy)


def test_transport_completion_and_boolean_approval_cannot_accept_external_work(records):
    value, _ = records
    with pytest.raises(ValueError, match="approval_required"):
        accept_work(value["work"], {"state": "completed", "approved": True})
    assert value["work"]["review"]["status"] == "unreviewed"


def test_partial_or_foreign_work_cannot_be_promoted_even_after_a_backend_outcome(records):
    value, _ = records
    with pytest.raises(ValueError, match="incomplete_work"):
        accept_work(
            {**value["work"], "status": "draft"},
            {"state": "completed", "outcome": {"stored": True}},
        )
    with pytest.raises(ContractValidationError):
        accept_work(
            {**value["work"], "scope": {**value["task"]["scope"], "customerId": "foreign"}},
            {"state": "completed", "outcome": {"stored": True}},
            expected_scope=value["task"]["scope"],
        )


def test_missing_input_is_distinct_from_review_and_corrected_input_is_a_new_assignment(records):
    value, policy = records
    missing = {**value["task"], "inputs": []}
    with pytest.raises(ContractValidationError) as failure:
        admit(value["charter"], missing, policy)
    assert failure.value.code == "missing_input"
    corrected = {**value["task"], "revision": "r2"}
    admit(value["charter"], corrected, policy)
    assert missing["status"] == "assigned" and corrected["revision"] == "r2"


def test_cancel_acknowledgement_survives_restart_and_rejects_late_work(records, tmp_path):
    value, _ = records
    file = tmp_path / "task.json"
    task = FixtureTask(file, value["task"])
    task.ready(value["work"])
    assert task.cancel(backend_ack="unknown")["task"]["status"] != "cancelled"
    assert task.cancel(backend_ack="stopped")["task"]["status"] == "cancelled"
    restarted = FixtureTask(file, value["task"])
    result = restarted.complete(value["work"], None)
    assert result["task"]["status"] == "cancelled"
    assert result["lateWorkAccepted"] is False


@pytest.mark.parametrize("ordering", ["cancel-first", "complete-first"])
def test_cancel_complete_orderings_keep_one_durable_terminal_outcome(records, tmp_path, ordering):
    value, _ = records
    file = tmp_path / "task.json"
    task = FixtureTask(file, value["task"])
    task.ready(value["work"])
    if ordering == "cancel-first":
        task.cancel(backend_ack="stopped")
        task.complete(value["work"], None)
        expected = "cancelled"
    else:
        task.complete(value["work"], {"stored": True})
        task.cancel(backend_ack="committed")
        expected = "completed"
    restarted = FixtureTask(file, value["task"])
    assert restarted.state["task"]["status"] == expected
    assert (
        restarted.complete(value["work"], {"stored": True} if expected == "completed" else None)[
            "task"
        ]["status"]
        == expected
    )


def test_deadline_records_uncertainty_and_suppresses_late_completion_without_replay(
    records, tmp_path
):
    value, _ = records
    task = FixtureTask(tmp_path / "task.json", value["task"])
    task.ready(value["work"])
    result = task.expire(
        now_ms=1000, deadline_ms=1000, tool_timeout_ms=200, cancellation_grace_ms=100, retries=0
    )
    assert result["task"]["status"] == "blocked"
    assert result["adapterFailure"] == {"code": "timeout", "effectUnknown": True}
    assert task.complete(value["work"], {"stored": True})["task"]["status"] == "blocked"


@pytest.mark.parametrize("terminal", ["completed", "cancelled"])
def test_a_late_deadline_cannot_rewrite_an_already_durable_terminal_outcome(
    records, tmp_path, terminal
):
    value, _ = records
    task = FixtureTask(tmp_path / "task.json", value["task"])
    task.ready(value["work"])
    if terminal == "completed":
        task.complete(value["work"], {"stored": True})
    else:
        task.cancel(backend_ack="stopped")
    result = task.expire(
        now_ms=1000, deadline_ms=1000, tool_timeout_ms=200, cancellation_grace_ms=100, retries=0
    )
    assert result["task"]["status"] == terminal


@pytest.mark.asyncio
async def test_unknown_external_fixture_mode_fails_before_state_or_tool_credentials():
    with pytest.raises(ValueError, match="unsupported_fixture_mode"):
        await execute({"mode": "unknown"})


@pytest.mark.asyncio
async def test_external_draft_builds_valid_current_context_from_actual_source_bytes(
    records, tmp_path, monkeypatch
):
    import hashlib
    from datetime import UTC, datetime, timedelta

    value, policy = records
    source_file = tmp_path / "source.las"
    source_file.write_bytes(b"literal permitted LAS fixture")
    evidence = copy.deepcopy(value["work"]["evidence"][0])
    evidence["hash"]["value"] = hashlib.sha256(source_file.read_bytes()).hexdigest()
    source = {"artifact": value["task"]["inputs"][0], "evidence": evidence}
    candidates = []

    async def tool(_backend, name, arguments):
        if name == "fetch_source":
            analysis = source
        elif name == "draft_finding":
            assert arguments["revision"] == "r1" and "work" not in arguments["finding"]
            work = {**value["work"], "evidence": [evidence]}
            analysis = {"work": work, "finding": arguments["finding"], "sourceArtifacts": [source]}
        else:
            assert name == "prepare_review"
            candidates.append(arguments["candidate"])
            analysis = {
                "state": "awaiting-review",
                "reviewId": "review.external",
                "packetDigest": "a" * 64,
            }
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr("external_employee.call_tool", tool)
    settings = {
        "charter": value["charter"],
        "task": value["task"],
        "policy": policy,
        "taskStateFile": str(tmp_path / "task.json"),
        "endpoint": "http://127.0.0.1:1/mcp",
        "tokenFile": str(tmp_path / "unused-token"),
        "sourceFile": str(source_file),
        "sourceId": evidence["id"],
        "contextTemplate": value["context"],
        "workRevision": "r1",
        "contextPolicy": value["context"]["contextPolicy"],
        "retentionPolicy": value["context"]["retention"]["policy"],
        "expiresAt": (datetime.now(UTC) + timedelta(hours=1)).isoformat(timespec="milliseconds"),
        "expectedHead": None,
    }
    result = await execute(settings)
    assert result["state"] == "awaiting-review"
    assert len(candidates) == 1
    validate_contract(candidates[0]["context"], {"expectedScope": policy["scope"]})
    assert candidates[0]["work"]["evidence"][0]["hash"] == evidence["hash"]
