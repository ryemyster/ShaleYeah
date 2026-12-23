"""What one employee remembers across tasks: work that a person approved (#823).

A reviewer adds a finding with the packet and decision from the review system. The employee
can only recall it; no tool, message or model output can add, change or extend a memory. Each
recall checks again that the finding is current and that this task may use its sources.

This store belongs to one customer and one employee. A task's own records, including
`ContextCatalog.put_shared`, stay in that task's catalog.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sqlite3
import sys
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from jsonschema import Draft202012Validator
from shaleyeah_contracts import validate_contract

from .audit import open_audit
from .context import (
    LESSON,
    ContextError,
    _guard,
    _timestamp,
    approved_by,
    canonical,
    decided_on,
    open_private_database,
)
from .model_profiles import read_private_json

_VERSION = "0.1.0"
_MAX_PACKET = 8_388_608
_TEXT = {"type": "string", "minLength": 1, "maxLength": 128}
_PATH = {"type": "string", "pattern": "^/", "maxLength": 4096}


def _object(properties: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


def _number(maximum: int) -> dict[str, Any]:
    return {"type": "integer", "minimum": 1, "maximum": maximum}


_POLICY = _object({"id": _TEXT, "version": _TEXT})
_SETTINGS = Draft202012Validator(
    _object({
        "version": {"const": _VERSION},
        "owner": _object({"customerId": _TEXT, "employeeId": _TEXT}),
        "directory": _PATH,
        "auditFile": _PATH,
        "localReviewer": _object({"uid": {"type": "integer", "minimum": 0}, "subjectId": _TEXT}),
        "reviewerIds": {"type": "array", "items": _TEXT, "minItems": 1, "maxItems": 64},
        # Which licences allow a conclusion to be kept for later tasks, and to be exported.
        "sources": {
            "type": "array",
            "maxItems": 64,
            "items": _object({"usagePolicy": _POLICY, "export": {"type": "boolean"}}),
        },
        "policy": _POLICY,
        "retention": _object({"policy": _POLICY, "seconds": _number(315_360_000)}),
        "maxEntries": _number(10_000),
        "maxRecalled": _number(64),
    })
)
_PACKET = Draft202012Validator({
    "type": "object",
    "properties": {
        "packetDigest": _TEXT,
        "state": _TEXT,
        "expiresAt": _TEXT,
        "decision": {"type": "object"},
        "packet": {
            "type": "object",
            "properties": {name: {"type": "object"} for name in ("work", "request", "task")},
            "required": ["work", "request", "task"],
        },
    },
    "required": ["packetDigest", "state", "expiresAt", "decision", "packet"],
})
# Words that say nothing about the subject of a question.
_COMMON = frozenset(
    "a about all an and any are as at be by can did do does for from had has have here how i in is "
    "it its me my of on or our please show tell than that the their them there these they this to "
    "was we were what when where which who why will with you your".split()
)


def key_words(text: str) -> list[str]:
    """Lower-case words without a plural ending, so that `curves` finds `curve`."""
    found = (word for word in re.findall(r"[a-z0-9]+", text.lower()) if word not in _COMMON)
    return [word[:-1] if len(word) > 3 and word.endswith("s") else word for word in found]


def rank(query: str, texts: list[str]) -> list[int]:
    """The texts that share a word with the question, best first (the BM25 formula)."""
    asked = set(key_words(query))
    documents = [Counter(key_words(text)) for text in texts]
    usual = sum(sum(words.values()) for words in documents) / max(1, len(documents))
    holding = {word: sum(word in words for words in documents) for word in asked}

    def score(words: Counter[str]) -> float:
        length = 0.25 + 0.75 * sum(words.values()) / (usual or 1)
        return sum(
            math.log(1 + (len(documents) - holding[word] + 0.5) / (holding[word] + 0.5))
            * words[word] * 2.2 / (words[word] + 1.2 * length)
            for word in asked
            if words[word]
        )

    scores = [(score(words), index) for index, words in enumerate(documents)]
    return [index for value, index in sorted(scores, key=lambda item: (-item[0], item[1])) if value > 0]


def _subject(work: dict[str, Any]) -> str:
    """The part of a finding that a question can be about."""
    parts = [work["findings"], work["assumptions"], work["uncertainty"]]
    return " ".join([work["artifact"]["id"], work["scope"]["assetId"], canonical(parts).decode()])


@dataclass(frozen=True)
class Remembered:
    """One finding or lesson that may still be used. A finding has the decision behind it."""

    body: dict[str, Any]
    shared: dict[str, Any] | None


class EmployeeMemory:
    def __init__(self, settings: dict[str, Any]):
        self.settings, self.owner = settings, settings["owner"]
        self.clock = lambda: datetime.now(UTC)
        self._audit = open_audit(settings["auditFile"])
        self._db = open_private_database(settings["directory"], "memory.sqlite", _VERSION)
        # Kept apart, so that restoring an old copy of the memories cannot undo a deletion.
        self._ledger = open_private_database(settings["directory"], "deletions.sqlite", _VERSION)
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS memories(id TEXT, revision TEXT, asset TEXT, body BLOB, "
            "digest TEXT, shared TEXT, remembered_at TEXT, remembered_by TEXT, expires_at TEXT, "
            "status TEXT, reason TEXT, PRIMARY KEY(id, revision))"
        )
        self._ledger.execute(
            "CREATE TABLE IF NOT EXISTS deletions(id TEXT, revision TEXT, PRIMARY KEY(id, revision))"
        )

    def close(self) -> None:
        self._db.close()
        self._ledger.close()

    def audited(self, operation: str, details: dict[str, Any]) -> None:
        try:
            self._audit({"event": "memory", "operation": operation, **self.owner, **details})
        except OSError:
            raise ContextError("audit_unavailable") from None

    def _change(self, operation: str, details: dict[str, Any], *statements: tuple[str, tuple]) -> None:
        """Audit a change, then make it. If either fails, nothing has changed."""
        try:
            self._db.execute("BEGIN IMMEDIATE")
            for statement, values in statements:
                self._db.execute(statement, values)
            self.audited(operation, details)
            self._db.execute("COMMIT")
        except BaseException as error:
            if self._db.in_transaction:
                self._db.execute("ROLLBACK")
            if isinstance(error, sqlite3.Error):
                raise ContextError("storage_unavailable") from None
            raise

    def reviewer(self) -> str:
        """The enrolled person at this machine. It is never the employee or a message."""
        person = self.settings["localReviewer"]
        if person["uid"] != os.getuid() or person["subjectId"] not in self.settings["reviewerIds"]:
            raise ContextError("access_denied")
        return person["subjectId"]

    def _deleted(self, id: str, revision: str) -> bool:
        query = "SELECT 1 FROM deletions WHERE id=? AND revision=?"
        return self._ledger.execute(query, (id, revision)).fetchone() is not None

    def _status(self, row: sqlite3.Row) -> str:
        if self._deleted(row["id"], row["revision"]):
            return "deleted"
        if row["status"] == "current" and _timestamp(row["expires_at"]) <= self.clock():
            return "expired"
        return row["status"]

    def _rows(self) -> list[sqlite3.Row]:
        return self._db.execute("SELECT * FROM memories ORDER BY id, revision").fetchall()

    def _current_rows(self) -> list[sqlite3.Row]:
        return [row for row in self._rows() if self._status(row) == "current"]

    # What a reviewer can do.

    def remember(self, packet: Any, *, everywhere: bool = False) -> dict[str, str]:
        """Keep the exact work that a reviewer approved, for its asset or for every asset."""
        reviewer = self.reviewer()
        work, decision = self._approved(packet)
        id, revision = work["artifact"]["id"], work["artifact"]["revision"]
        body = canonical(work)
        digest = hashlib.sha256(body).hexdigest()
        if self._deleted(id, revision):
            raise ContextError("deleted")
        same = next((row for row in self._rows() if (row["id"], row["revision"]) == (id, revision)), None)
        if same is not None:
            if same["digest"] != digest or self._status(same) != "current":
                raise ContextError("revision_mismatch")
            return dict(work["artifact"])
        shared = {
            "artifact": work["artifact"],
            "origin": work["scope"],
            "evidence": work["evidence"],
            "reviewDecisionRef": {"id": decision["id"], "revision": decision["revision"]},
            "usagePolicy": self.settings["policy"],
            "retentionPolicy": self.settings["retention"]["policy"],
        }
        asset = None if everywhere else work["scope"]["assetId"]
        self._change(
            "remember",
            {"id": id, "revision": revision, "subjectId": reviewer, "asset": asset,
             "decisionId": decision["id"]},
            ("UPDATE memories SET status='superseded', reason='newer_revision' WHERE id=? AND status='current'", (id,)),
            self._insertion(work, asset, shared, reviewer),
        )
        return dict(work["artifact"])

    def _insertion(self, body: dict[str, Any], asset: str | None, shared: Any, reviewer: str) -> tuple[str, tuple]:
        if len(self._rows()) >= self.settings["maxEntries"]:
            raise ContextError("record_limit")
        now, stored = self.clock(), canonical(body)
        expires = now + timedelta(seconds=self.settings["retention"]["seconds"])
        values = (
            body["artifact"]["id"], body["artifact"]["revision"], asset, stored,
            hashlib.sha256(stored).hexdigest(), json.dumps(shared), now.isoformat(), reviewer, expires.isoformat(),
        )
        return "INSERT INTO memories VALUES (?,?,?,?,?,?,?,?,?,'current',NULL)", values

    def learn(self, lesson: dict[str, Any], *, asset: str | None, replaces: str | None = None) -> dict[str, str]:
        """Keep advice that the reviewer approved (see `learning`). It is never evidence."""
        reviewer = self.reviewer()
        _guard(lesson)
        self._change(
            "lesson",
            {"id": lesson["artifact"]["id"], "subjectId": reviewer, "asset": asset, "replaces": replaces,
             "decisions": [item["decisionId"] for item in lesson["learnedFrom"]]},
            ("UPDATE memories SET status='superseded', reason='replaced' WHERE id=? AND status='current'", (replaces,)),
            self._insertion(lesson, asset, None, reviewer),
        )
        return dict(lesson["artifact"])

    def lessons(self) -> list[dict[str, Any]]:
        """The advice in force, newest first."""
        rows = sorted(self._current_rows(), key=lambda row: row["remembered_at"], reverse=True)
        return [body for row in rows if (body := self._read(row).body)["kind"] == LESSON]

    def decided(self, packet: Any, *, approved: bool) -> tuple[dict[str, Any], dict[str, Any]]:
        """Check that an enrolled reviewer decided on exactly this work, and it is unchanged."""
        if not _PACKET.is_valid(packet):
            raise ContextError("invalid_contract")
        content, decision = packet["packet"], packet["decision"]
        if hashlib.sha256(canonical(content)).hexdigest() != packet["packetDigest"]:
            raise ContextError("integrity_failure")
        states = ("approved", "completed") if approved else ("changes-requested", "rejected")
        if packet["state"] not in states:
            raise ContextError("approval_required")
        if _timestamp(packet["expiresAt"]) <= self.clock():
            raise ContextError("expired")
        work, bound = content["work"], decided_on
        if approved:
            refs = [{"id": decision.get("id"), "revision": decision.get("revision")}]
            work, bound = {**work, "status": "final", "review": {"status": "approved", "decisionRefs": refs}}, approved_by
        try:
            for record in (work, decision, content["request"], content["task"]):
                validate_contract(record)
        except ValueError:
            raise ContextError("invalid_contract") from None
        if any(work["scope"][name] != value for name, value in self.owner.items()):
            raise ContextError("scope_mismatch")
        if (
            not bound(work, decision, content["request"], content["task"])
            or decision["reviewer"]["principalId"] not in self.settings["reviewerIds"]
        ):
            raise ContextError("approval_required")
        return work, decision

    def _approved(self, packet: Any) -> tuple[dict[str, Any], dict[str, Any]]:
        work, decision = self.decided(packet, approved=True)
        if self._withheld(work, "keep"):
            raise ContextError("access_denied")
        _guard(work)
        return work, decision

    def _withheld(self, work: dict[str, Any], purpose: str) -> bool:
        allowed = [
            source["usagePolicy"]
            for source in self.settings["sources"]
            if purpose == "keep" or source["export"]
        ]
        return any(evidence["usagePolicy"] not in allowed for evidence in work["evidence"])

    def forget(self, id: str) -> None:
        """Delete every revision for good. The ledger remembers only its ID and revision."""
        reviewer = self.reviewer()
        found = [row["revision"] for row in self._rows() if row["id"] == id]
        if not found:
            raise ContextError("missing_input")
        self.audited("forget", {"id": id, "revisions": found, "subjectId": reviewer})
        self._remove([(id, revision) for revision in found])

    def _remove(self, removed: list[tuple[str, str]]) -> None:
        try:
            self._ledger.executemany("INSERT OR IGNORE INTO deletions VALUES (?,?)", removed)
            self._db.executemany("DELETE FROM memories WHERE id=? AND revision=?", removed)
            self._db.execute("VACUUM")
        except sqlite3.Error:
            raise ContextError("storage_unavailable") from None

    def purge_expired(self) -> int:
        """Delete what has reached the end of its retention, or was deleted before a restore."""
        gone = [
            (row["id"], row["revision"]) for row in self._rows() if self._status(row) in ("expired", "deleted")
        ]
        if gone:
            self.audited("purge", {"memories": [{"id": id, "revision": revision} for id, revision in gone]})
            self._remove(gone)
        return len(gone)

    def entries(self) -> list[dict[str, Any]]:
        """What is remembered, without the text."""
        return [
            {"id": row["id"], "revision": row["revision"], "asset": row["asset"], "status": self._status(row),
             "reason": row["reason"], "rememberedAt": row["remembered_at"], "rememberedBy": row["remembered_by"],
             "expiresAt": row["expires_at"]}
            for row in self._rows()
        ]

    def export(self) -> dict[str, Any]:
        """Everything still remembered, except what its source licence keeps here."""
        reviewer = self.reviewer()
        entries, withheld = [], []
        for row in self._current_rows():
            known = self._read(row)
            if self._withheld(known.body, "export"):
                withheld.append({"id": row["id"], "revision": row["revision"], "reason": "access_denied"})
                continue
            entries.append({
                "record": known.body, "asset": row["asset"],
                "rememberedAt": row["remembered_at"], "rememberedBy": row["remembered_by"], "expiresAt": row["expires_at"],
            })
        self.audited("export", {"subjectId": reviewer, "exported": len(entries), "withheld": len(withheld)})
        return {"version": _VERSION, "owner": self.owner, "entries": entries, "withheld": withheld}

    # What the employee's runtime can do.

    def _read(self, row: sqlite3.Row) -> Remembered:
        if hashlib.sha256(row["body"]).hexdigest() != row["digest"]:
            raise ContextError("integrity_failure")
        return Remembered(json.loads(row["body"]), json.loads(row["shared"]))

    def recall(self, scope: Mapping[str, str], query: str, inputs: list[dict[str, Any]]) -> list[dict[str, str]]:
        """Choose memories that may help with this question. Reading one checks it again."""
        given = {item["id"]: item["revision"] for item in inputs}
        found, lessons = [], []
        for row in self._current_rows():
            work = self._read(row).body
            if row["asset"] not in (None, scope["assetId"]):
                continue
            if work["kind"] == LESSON:
                lessons.append((row["remembered_at"], work))
                continue
            other_revision = any(
                given.get(evidence["id"]) not in (None, evidence["revision"], evidence["hash"]["value"])
                for evidence in work["evidence"]
            )
            # A task already has its own work, and an assigned source outranks what an older one said.
            if work["scope"]["taskId"] != scope["taskId"] and not other_revision:
                found.append(work)
        limit = self.settings["maxRecalled"]
        # Advice applies whatever the question is about; a finding has to match it.
        newest = [work for _, work in sorted(lessons, key=lambda item: item[0], reverse=True)[:limit]]
        best = [found[index] for index in rank(query, [_subject(work) for work in found])[:limit]]
        chosen = [{name: body["artifact"][name] for name in ("id", "revision")} for body in [*newest, *best]]
        if chosen:
            self.audited("recall", {"taskId": scope["taskId"], "memories": chosen})
        return chosen

    def current(self, ref: Mapping[str, str]) -> Remembered:
        row = self._db.execute(
            "SELECT * FROM memories WHERE id=? AND revision=?", (ref["id"], ref["revision"])
        ).fetchone()
        if row is None or self._status(row) != "current":
            raise ContextError("memory_unavailable")
        return self._read(row)

    def deny(self, ref: Mapping[str, str], scope: Mapping[str, str], reason: str) -> None:
        self.audited("denied", {"id": ref["id"], "revision": ref["revision"], "taskId": scope["taskId"], "reason": reason})

    def supersede(self, evidence: dict[str, Any]) -> None:
        """Retire findings that rest on an older revision of a source that was just read."""
        for row in self._current_rows():
            if any(
                old["id"] == evidence["id"]
                and old["hash"] != evidence["hash"]
                and _timestamp(old["asOf"]) <= _timestamp(evidence["asOf"])
                for old in self._read(row).body["evidence"]
            ):
                self._change(
                    "supersede",
                    {"id": row["id"], "revision": row["revision"], "sourceId": evidence["id"]},
                    ("UPDATE memories SET status='superseded', reason='newer_source' WHERE id=? AND revision=?",
                     (row["id"], row["revision"])),
                )


def load_employee_memory(file: str, owner: Mapping[str, str]) -> EmployeeMemory:
    """Open one employee's memory from its private settings. An unsafe file stops startup."""
    try:
        settings = read_private_json(file)
        if not _SETTINGS.is_valid(settings):
            raise ValueError("memory settings")
    except (OSError, ValueError):
        raise ContextError("invalid_configuration") from None
    if settings["owner"] != dict(owner):
        raise ContextError("scope_mismatch")
    return EmployeeMemory(settings)


def _write_new(path: str, value: Any) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as file:
        file.write(json.dumps(value, indent=2) + "\n")


def _run(memory: EmployeeMemory, options: argparse.Namespace) -> Any:
    if options.command == "remember":
        kept = memory.remember(read_private_json(options.packet, _MAX_PACKET), everywhere=options.every_asset)
        return {"id": kept["id"], "revision": kept["revision"]}
    if options.command == "forget":
        memory.forget(options.id)
        return {"forgotten": options.id}
    if options.command == "purge":
        return {"purged": memory.purge_expired()}
    if options.command == "export":
        exported = memory.export()
        _write_new(options.file, exported)
        return {"exported": len(exported["entries"]), "withheld": exported["withheld"]}
    return memory.entries()


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Manage what an employee remembers. For its reviewer.")
    parser.add_argument("--settings", required=True, help="the employee's private memory settings")
    commands = parser.add_subparsers(dest="command", required=True)
    remember = commands.add_parser("remember", help="keep an approved finding")
    remember.add_argument("packet", help="the private file that the review command `inspect` wrote")
    remember.add_argument("--every-asset", action="store_true", help="not only the asset it came from")
    commands.add_parser("list", help="show what is remembered, without the text")
    commands.add_parser("forget", help="delete a finding for good").add_argument("id")
    commands.add_parser("export", help="write everything to a new private file").add_argument("file")
    commands.add_parser("purge", help="delete what has reached the end of its retention")
    options = parser.parse_args(arguments)
    memory = None
    try:
        owner = read_private_json(options.settings).get("owner")
        memory = load_employee_memory(options.settings, owner)
        print(json.dumps(_run(memory, options), indent=2))
        return 0
    except ContextError as error:
        print(f"Not done: {error.code}", file=sys.stderr)
    except (OSError, ValueError, AttributeError, TypeError):
        print("Not done: a file is missing, unsafe or not in the expected form", file=sys.stderr)
    finally:
        if memory is not None:
            memory.close()
    return 1


if __name__ == "__main__":
    sys.exit(main())
