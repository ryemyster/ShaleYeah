"""Which turns were asked and how they ended. It holds no conversation text."""

from __future__ import annotations

import fcntl
import hashlib
import json
import os
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ..context import ContextError, canonical, private_file

_COLUMNS = "turn_id,task_id,status,code,turn_ref,digest,started_at,ended_at"
_RECENT = 20


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


class TurnLedger:
    def __init__(self, directory: Path):
        # One process owns the records; otherwise a restart could not tell which turns it lost.
        self._lock = os.open(private_file(directory, "service.lock"), os.O_RDWR | os.O_NOFOLLOW)
        try:
            fcntl.flock(self._lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(self._lock)
            raise ContextError("writer_unavailable") from None
        self._db = sqlite3.connect(private_file(directory, "turns.sqlite"), isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA synchronous=FULL")
        self._db.execute(
            """CREATE TABLE IF NOT EXISTS turns(
                number INTEGER PRIMARY KEY AUTOINCREMENT, turn_id TEXT UNIQUE NOT NULL,
                task_id TEXT NOT NULL, message_id TEXT, digest TEXT NOT NULL,
                status TEXT NOT NULL, code TEXT, turn_ref TEXT,
                started_at TEXT NOT NULL, ended_at TEXT, UNIQUE(task_id, message_id))"""
        )
        self._db.execute(
            "UPDATE turns SET status='interrupted', code='interrupted', ended_at=? "
            "WHERE status='running'",
            (_now(),),
        )

    @staticmethod
    def digest(subject_id: str, text: str) -> str:
        return hashlib.sha256(canonical({"subjectId": subject_id, "text": text})).hexdigest()

    def start(self, task_id: str, subject_id: str, text: str, message_id: str | None):
        turn_id = "turn-" + uuid.uuid4().hex
        self._db.execute(
            "INSERT INTO turns(turn_id,task_id,message_id,digest,status,started_at) "
            "VALUES (?,?,?,?,'running',?)",
            (turn_id, task_id, message_id, self.digest(subject_id, text), _now()),
        )
        return self._one("turn_id=?", turn_id)

    def finish(self, turn_id: str, status: str, code: str | None, turn_ref: dict | None):
        self._db.execute(
            "UPDATE turns SET status=?, code=?, turn_ref=?, ended_at=? WHERE turn_id=?",
            (status, code, json.dumps(turn_ref) if turn_ref else None, _now(), turn_id),
        )
        return self._one("turn_id=?", turn_id)

    def by_id(self, task_id: str, turn_id: str):
        return self._one("task_id=? AND turn_id=?", task_id, turn_id)

    def by_message(self, task_id: str, message_id: str):
        return self._one("task_id=? AND message_id=?", task_id, message_id)

    def recent(self, task_id: str) -> list[dict[str, Any]]:
        rows = self._db.execute(
            f"SELECT {_COLUMNS} FROM turns WHERE task_id=? ORDER BY number DESC LIMIT ?",
            (task_id, _RECENT),
        ).fetchall()
        return [self._turn(row) for row in reversed(rows)]

    def _one(self, where: str, *values: str) -> dict[str, Any] | None:
        row = self._db.execute(f"SELECT {_COLUMNS} FROM turns WHERE {where}", values).fetchone()
        return self._turn(row) if row else None

    @staticmethod
    def _turn(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "turnId": row["turn_id"],
            "taskId": row["task_id"],
            "status": row["status"],
            "code": row["code"],
            "turnRef": json.loads(row["turn_ref"]) if row["turn_ref"] else None,
            "digest": row["digest"],
            "startedAt": row["started_at"],
            "endedAt": row["ended_at"],
        }

    def close(self) -> None:
        self._db.close()
        os.close(self._lock)
