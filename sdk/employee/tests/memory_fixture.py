"""A reviewer's private files: approved review packets and the settings of one employee's memory."""

import copy
import hashlib
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

from shaleyeah_employee.context import canonical

RECORDS = json.loads((Path(__file__).parents[3] / "contracts/fixtures/records.json").read_text())
SOURCE = json.loads((Path(__file__).parent / "fixtures/source.json").read_text())
OWNER = {"customerId": "operator-demo", "employeeId": "reporter"}
REVIEWER = "reviewer.jane"


def when(**offset):
    return (datetime.now(UTC) + timedelta(**offset)).isoformat(timespec="milliseconds")


def private(root, name, value):
    file = root / name
    file.write_text(json.dumps(value))
    file.chmod(0o600)
    return str(file)


class Reviews:
    """What the review system hands an enrolled reviewer after a decision (`review.mjs inspect`)."""

    def __init__(self, scope=None):
        self.scope = {**OWNER, "assetId": "asset.north", "taskId": "task.earlier", **(scope or {})}
        self.evidence = copy.deepcopy(SOURCE["evidence"])
        self.evidence["asOf"] = when(minutes=-5)

    def approved(self, id="work.porosity", finding="Apparent density porosity 0.18", *, revision="r1", **changes):
        artifact = {"id": id, "revision": revision, "uri": f"urn:example:{id}:{revision}"}
        source = {"id": self.evidence["id"], "revision": "r1", "uri": self.evidence["uri"]}
        work = {
            **copy.deepcopy(RECORDS["work"]),
            "scope": self.scope,
            "taskRevision": "r1",
            "artifact": artifact,
            "status": "ready_for_review",
            "inputs": [source],
            "evidence": [self.evidence],
            "assumptions": [],
            "blockers": [],
            "uncertainty": "Uncalibrated",
            "findings": [{
                "id": "finding.main", "basis": "measured", "value": finding, "unit": "text",
                "evidenceIds": [self.evidence["id"]], "assumptionIds": [],
            }],
            "review": {"status": "unreviewed", "decisionRefs": []},
        }
        same = {"scope": self.scope, "taskRevision": "r1", "productRef": artifact}
        request = {**copy.deepcopy(RECORDS["reviewRequest"]), **same}
        decision = {**copy.deepcopy(RECORDS["approveDecision"]), **same}
        decision["id"] = f"decision.{id}.{revision}"
        decision["requestRef"] = {"id": request["id"], "revision": request["revision"]}
        decision["reviewer"] = {"principalId": REVIEWER, "authorityPolicy": request["reviewerPolicy"]}
        task = {**copy.deepcopy(RECORDS["task"]), "scope": self.scope, "id": self.scope["taskId"],
                "revision": "r1", "inputs": [source]}
        packet = {"version": "0.1.0", "work": work, "request": request, "task": task}
        value = {
            "reviewId": request["id"],
            "packetDigest": hashlib.sha256(canonical(packet)).hexdigest(),
            "state": "completed",
            "expiresAt": when(hours=1),
            "packet": packet,
            "decision": decision,
        }
        return json.loads(json.dumps({**value, **changes}))  # No shared parts, as in a file.


def memory_settings(root, **changes):
    folder = root / "memory"
    value = {
        "version": "0.1.0",
        "owner": OWNER,
        "directory": str(folder),
        "auditFile": str(folder / "audit.jsonl"),
        "localReviewer": {"uid": os.getuid(), "subjectId": REVIEWER},
        "reviewerIds": [REVIEWER],
        "sources": [{"usagePolicy": SOURCE["evidence"]["usagePolicy"], "export": True}],
        "policy": {"id": "policy.employee-memory", "version": "r1"},
        "retention": {"policy": {"id": "retention.employee-memory", "version": "r1"}, "seconds": 86400},
        "maxEntries": 100,
        "maxRecalled": 4,
        **changes,
    }
    return private(root, "memory.json", value)


def audit_of(root):
    file = root / "memory/audit.jsonl"
    return [json.loads(line) for line in file.read_text().splitlines()] if file.exists() else []
