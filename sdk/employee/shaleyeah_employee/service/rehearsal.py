"""Set up a role's service on this machine for its own tests, from private files as an operator would.

Use it with `scripted_models`. It writes the files that the service guide describes, so a test also
shows that those files are enough.
"""

from __future__ import annotations

import json
import socket
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_urlsafe
from typing import Any

from .conversations import Caller, EmployeeService


def private_file(file: Path, value: Any) -> str:
    """Write text or JSON that only this user can read."""
    file.write_text(value if isinstance(value, str) else json.dumps(value))
    file.chmod(0o600)
    return str(file)


def soon(hours: float = 1) -> str:
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat()


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Rehearsal:
    """One task and one person who may discuss it. Change `task` and call `save` to change a right."""

    def __init__(self, root: Path, task: Mapping[str, Any], *, person: str = "reviewer.jane"):
        self.root, self.person, self.token = root, person, token_urlsafe(32)
        self.port = free_port()
        self.task_id = task["scope"]["taskId"]
        self.task: dict[str, Any] = {
            "assignment": dict(task), "people": [person], "expiresAt": soon(), "revoked": False,
            "sources": {
                "usagePolicies": [{"id": "policy.operator-data", "version": "r1"}],
                "accessClassifications": ["restricted"],
                "retentionExpiresAt": soon(),
            },
        }

    def policy(self, **budget: int) -> dict[str, Any]:
        return {
            "version": "0.1.0",
            "contextPolicy": {"id": "policy.employee-context", "version": "r1"},
            "budget": {"maxItems": 16, "maxBytes": 131072, "maxTokens": 32000, **budget},
            "reservedTokens": 2048, "maxCountCalls": 40, "maxRecords": 512, "maxRecordBytes": 131072,
            "maxSourceAgeSeconds": 86400,
            "retention": {"policy": {"id": "policy.retention", "version": "r1"}, "seconds": 3600},
            "ranking": {"id": "lexical", "version": "1"},
        }

    def save(self, **budget: int) -> str:
        """Write every file and return the service settings."""
        write = lambda name, value: private_file(self.root / name, value)  # noqa: E731
        address = f"127.0.0.1:{self.port}"
        return write("service.json", {
            "version": "0.1.0", "bind": {"host": "127.0.0.1", "port": self.port},
            "allowedHosts": [address], "allowedOrigins": [],
            "stateDirectory": str(self.root / "service-state"),
            "auditFile": str(self.root / "service-audit.jsonl"),
            "contextPolicyFile": write("context-policy.json", self.policy(**budget)),
            "tasksFile": write("tasks.json", {"version": "0.1.0", "tasks": [self.task]}),
            "signIn": {"mode": "local", "people": {self.person: "file:" + write("person-token", self.token)}},
        })

    async def ask(self, service: EmployeeService, text: str) -> dict[str, Any]:
        """One finished turn, as this person."""
        caller = Caller(self.person)
        turn = await service.send(caller, self.task_id, text)
        return await service.wait(caller, self.task_id, turn["turnId"], 30)
