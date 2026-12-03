"""Bounded external-employee qualification fixture. No ADK or production runtime."""

import asyncio
import copy
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from shaleyeah_contracts import ContractValidationError, validate_contract
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig, call_tool


def admit(charter, task, policy):
    """Compare installed records with operator policy before resolving any tool credential."""
    validate_contract(charter, {"trustedAuthority": policy["authority"]})
    validate_contract(task, {"expectedScope": policy["scope"]})
    if task["scope"]["employeeId"] != charter["employeeId"] or any(
        capability not in charter["capabilities"] for capability in task["requiredCapabilities"]
    ):
        raise ContractValidationError("unsupported_capability")
    if not task["inputs"]:
        raise ContractValidationError("missing_input")


class FixtureTask:
    """Serialized event-order fixture for an external employee's durable business records.

    This is test-only state. Real protected effects and cancellation run against
    the installed MCP/client; this fixture neither grants authority nor replaces
    the repository's production review or employee runtimes.
    """

    def __init__(self, file, task):
        self.file = Path(file)
        validate_contract(task)
        if self.file.is_symlink():
            raise ValueError("private_fixture_state")
        self.state = (
            json.loads(self.file.read_text())
            if self.file.exists()
            else {"task": copy.deepcopy(task)}
        )
        validate_contract(
            self.state["task"],
            {"expectedScope": task["scope"], "expectedTaskRevision": task["revision"]},
        )
        self.save()

    def save(self):
        validate_contract(self.state["task"])
        descriptor, temporary = tempfile.mkstemp(dir=self.file.parent, prefix=".fixture-state-")
        try:
            with os.fdopen(descriptor, "w") as handle:
                json.dump(self.state, handle, allow_nan=False)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, self.file)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        return copy.deepcopy(self.state)

    def ready(self, work):
        validate_contract(
            work,
            {
                "expectedScope": self.state["task"]["scope"],
                "expectedTaskRevision": self.state["task"]["revision"],
            },
        )
        if self.state["task"]["status"] in {"cancelled", "completed", "blocked"}:
            raise ValueError("terminal_or_blocked_task")
        self.state["task"].update(status="awaiting_review", workProductRefs=[work["artifact"]])
        return self.save()

    def cancel(self, *, backend_ack):
        if self.state["task"]["status"] == "completed":
            return self.save()
        if backend_ack != "stopped":
            self.state["adapterFailure"] = {
                "code": "cancellation_unconfirmed",
                "effectUnknown": True,
            }
        else:
            self.state.pop("adapterFailure", None)
            self.state["task"]["status"] = "cancelled"
        return self.save()

    def complete(self, work, backend_outcome):
        validate_contract(
            work,
            {
                "expectedScope": self.state["task"]["scope"],
                "expectedTaskRevision": self.state["task"]["revision"],
            },
        )
        if self.state["task"]["status"] == "cancelled":
            if backend_outcome and backend_outcome.get("stored") is True:
                raise ValueError("unexpected_effect_after_cancel")
            self.state["lateWorkAccepted"] = False
        elif self.state.get("adapterFailure"):
            self.state["lateWorkAccepted"] = False
        elif self.state["task"]["status"] != "completed":
            if not backend_outcome or backend_outcome.get("stored") is not True:
                raise ValueError("approval_required")
            self.state["task"].update(status="completed", workProductRefs=[work["artifact"]])
            self.state["outcome"] = backend_outcome
        return self.save()

    def expire(self, *, now_ms, deadline_ms, tool_timeout_ms, cancellation_grace_ms, retries):
        assert now_ms >= deadline_ms and 0 < tool_timeout_ms <= deadline_ms
        assert 0 < cancellation_grace_ms <= deadline_ms and retries == 0
        if self.state["task"]["status"] in {"completed", "cancelled"}:
            return self.save()
        self.state["task"]["status"] = "blocked"
        self.state["adapterFailure"] = {"code": "timeout", "effectUnknown": True}
        return self.save()


def accept_work(work, checkpoint, *, expected_scope=None):
    """A transport completion or boolean is never an authenticated backend outcome."""
    options = {"expectedScope": expected_scope} if expected_scope else {}
    validate_contract(work, options)
    if work["status"] != "ready_for_review":
        raise ValueError("incomplete_work")
    if (
        checkpoint.get("state") != "completed"
        or checkpoint.get("outcome", {}).get("stored") is not True
    ):
        raise ValueError("approval_required")
    return {"state": "completed", "work": work, "outcome": checkpoint["outcome"]}


def write_private(file, value):
    descriptor = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        json.dump(value, handle, allow_nan=False)


async def execute(settings):
    if settings.get("mode") not in (None, "resume"):
        raise ValueError("unsupported_fixture_mode")
    # The fixture has only installed contracts/client dependencies. Importing an
    # ADK-backed role as an "external" employee would invalidate this control.
    google = importlib.util.find_spec("google")
    assert google is None or importlib.util.find_spec("google.adk") is None
    admit(settings["charter"], settings["task"], settings["policy"])
    journal = FixtureTask(settings["taskStateFile"], settings["task"])
    backend = MCPClientConfig(
        endpoint=settings["endpoint"],
        credential=FileBearerCredential(settings["tokenFile"]),
        allow_loopback_http=True,
    )

    async def tool(name, arguments):
        result = await call_tool(backend, name, arguments)
        payload = result.get("structuredContent", {})
        if result.get("isError") or payload.get("success") is not True:
            raise ValueError("tool_failure")
        return payload["analysis"]

    source = await tool("fetch_source", {"sourceId": settings["sourceId"]})
    # These are explicitly provided local fixture bytes; a URI alone does not
    # establish content, identity or a right to retrieve arbitrary files.
    actual_hash = hashlib.sha256(Path(settings["sourceFile"]).read_bytes()).hexdigest()
    assert source["evidence"]["hash"]["value"] == actual_hash
    assert source["artifact"] in settings["task"]["inputs"]
    if settings.get("mode") == "resume":
        retained = json.loads(Path(settings["stateFile"]).read_text())
        validate_contract(
            retained["work"],
            {
                "expectedScope": settings["policy"]["scope"],
                "expectedTaskRevision": settings["task"]["revision"],
            },
        )
        assert retained["work"]["evidence"] == [source["evidence"]]
        checkpoint = await tool("get_review_status", {"reviewId": retained["pending"]["reviewId"]})
        assert checkpoint["packetDigest"] == retained["pending"]["packetDigest"]
        if checkpoint["state"] == "approved":
            outcome = await tool(
                "save_finding",
                {key: checkpoint[key] for key in ("reviewId", "packetDigest", "grantId")},
            )
            checkpoint = {**checkpoint, "state": "completed", "outcome": outcome}
        if checkpoint["state"] != "completed":
            return {"state": checkpoint["state"], "work": retained["work"], "pending": checkpoint}
        durable = journal.complete(retained["work"], checkpoint["outcome"])
        assert durable["task"]["status"] == "completed"
        return accept_work(retained["work"], checkpoint, expected_scope=settings["policy"]["scope"])
    analysis = await tool("analyze_formation", {"filePath": settings["sourceFile"]})
    index = analysis["inputReview"]["input"]["index"]
    work = copy.deepcopy(settings["workTemplate"])
    work.update(
        scope=settings["task"]["scope"],
        taskRevision=settings["task"]["revision"],
        inputs=[source["artifact"]],
        evidence=[source["evidence"]],
        artifact=settings["productRef"],
        assumptions=[],
        uncertainty="Literal source measurements only; domain interpretation remains unreviewed",
        confidence=0,
        blockers=[],
        review={"status": "unreviewed", "decisionRefs": []},
        findings=[
            {
                "id": "finding.depth",
                "basis": "measured",
                "value": index["start"],
                "unit": index["unit"],
                "evidenceIds": [source["evidence"]["id"]],
                "assumptionIds": [],
            }
        ],
    )
    validate_contract(
        work,
        {
            "expectedScope": settings["policy"]["scope"],
            "expectedTaskRevision": settings["task"]["revision"],
        },
    )
    context = copy.deepcopy(settings["contextTemplate"])
    context.update(
        scope=work["scope"],
        taskRevision=work["taskRevision"],
        contextPolicy=settings["contextPolicy"],
        selectedEvidence=work["evidence"],
        workingArtifactRefs=[work["artifact"]],
        sharedKnowledge=[],
        assembledAt=datetime.now(UTC).isoformat(timespec="milliseconds"),
        retention={"policy": settings["retentionPolicy"], "expiresAt": settings["expiresAt"]},
    )
    validate_contract(context, {"expectedScope": settings["policy"]["scope"]})
    candidate = {
        "work": work,
        "context": context,
        "evaluations": [
            {
                "id": "eval.external-fixture",
                "revision": "r1",
                "result": "reported",
                "failures": ["Literal fixture measurements; no professional acceptance"],
            }
        ],
        "finding": {
            "findingType": "formation",
            "title": "External employee source-backed LAS",
            "summary": "Literal measurements; interpretation requires human review",
            "confidence": 0,
            "dataSource": settings["sourceId"],
        },
    }
    pending = await tool(
        "prepare_review", {"candidate": candidate, "expectedHead": settings["expectedHead"]}
    )
    assert pending["state"] == "awaiting-review" and not pending.get("grantId")
    journal.ready(work)
    return {
        "state": "awaiting-review",
        "work": work,
        "context": context,
        "pending": pending,
        "adkInstalled": False,
        "sourceSha256": actual_hash,
    }


async def main():
    settings = json.loads(Path(sys.argv[1]).read_text())
    result = await execute(settings)
    write_private(sys.argv[2], result)


if __name__ == "__main__":
    asyncio.run(main())
