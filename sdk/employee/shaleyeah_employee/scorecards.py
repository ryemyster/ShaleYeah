"""Keep the production records of one customer's employees, and ask how they are doing (#834).

The store holds identities, times and counts from the review system and the employee's host. It
never holds work, reasons or questions. The scoring rules are in `shaleyeah_evaluations`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.production import (
    alerts,
    gate,
    scorecards,
    validate_record,
    version_of,
)
from shaleyeah_evaluations.runner import validate_report

from .context import ContextError, _timestamp, canonical, open_private_database
from .model_profiles import read_private_json

_VERSION = "0.1.0"
_MAX_FILE = 33_554_432
_DECIDED = ("reviewId", "requestedAt", "workRef", "contextRef", "decision")


class ScorecardStore:
    def __init__(self, directory: str | Path, customer_id: str):
        self.customer_id = customer_id
        self._db = open_private_database(directory, "scorecards.sqlite", _VERSION)
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS records(kind TEXT, id TEXT, body TEXT, PRIMARY KEY(kind, id))"
        )

    def close(self) -> None:
        self._db.close()

    def _ours(self, customer_id: str) -> None:
        if customer_id != self.customer_id:
            raise ContextError("scope_mismatch")

    def _find(self, kind: str, id: str) -> dict[str, Any] | None:
        row = self._db.execute("SELECT body FROM records WHERE kind=? AND id=?", (kind, id)).fetchone()
        return json.loads(row["body"]) if row else None

    def _put(self, kind: str, id: str, value: dict[str, Any]) -> None:
        self._db.execute(
            "INSERT OR REPLACE INTO records VALUES (?,?,?)", (kind, id, canonical(value).decode())
        )

    def _put_once(self, kind: str, id: str, value: dict[str, Any]) -> None:
        """The same record may arrive again. Another one with its name may not replace it."""
        known = self._find(kind, id)
        if known is not None and canonical(known) != canonical(value):
            raise ContextError("revision_mismatch")
        self._put(kind, id, value)

    def record(self, *, outcomes: Any = None, runs: list | None = None, reports: list | None = None) -> dict[str, int]:
        """Add one export, completely or not at all. Repeating it changes nothing."""
        try:
            self._db.execute("BEGIN IMMEDIATE")
            for run in runs or []:
                self._ours(validate_record(run, "production-run")["scope"]["customerId"])
                self._put_once("run", run["id"], run)
            for report in reports or []:
                validate_report(report)
                self._ours(report["scope"]["customerId"])
                self._put("report", hashlib.sha256(canonical(report)).hexdigest(), report)
            if outcomes is not None:
                scope = validate_record(outcomes, "review-outcomes")["scope"]
                self._ours(scope["customerId"])
                for review in outcomes["reviews"]:
                    self._put_review({**review, "scope": scope})
            self._db.execute("COMMIT")
        except BaseException as error:
            if self._db.in_transaction:
                self._db.execute("ROLLBACK")
            if isinstance(error, sqlite3.Error):
                raise ContextError("storage_unavailable") from None
            raise
        return {kind: len(found) for kind, found in self.records().items()}

    def _put_review(self, review: dict[str, Any]) -> None:
        """A review moves on, and the review system erases old packets. A person's decision never
        changes; one that a policy made can be taken back, or replaced by a person."""
        known = self._find("review", review["reviewId"])
        if known is not None:
            by_policy = known["decision"] is not None and known["decision"]["approver"] == "policy"
            for name in _DECIDED:
                if name == "decision" and by_policy:
                    continue
                if review[name] is None:
                    review[name] = known[name]
                elif known[name] is not None and known[name] != review[name]:
                    raise ContextError("revision_mismatch")
        self._put("review", review["reviewId"], review)

    def defect(self, work_ref: dict[str, str], reported_by: str) -> dict[str, Any]:
        """Note that a person found a fault in approved work."""
        approved = any(
            review["workRef"] == work_ref and review["decision"] and review["decision"]["status"] == "approved"
            for review in self.records()["reviews"]
        )
        if not approved:
            raise ContextError("missing_input")
        number = 1 + self._db.execute("SELECT COUNT(*) FROM records WHERE kind='defect'").fetchone()[0]
        value = {
            "version": _VERSION, "kind": "escaped-defect", "id": f"defect.{number:06d}",
            "customerId": self.customer_id, "workRef": work_ref,
            "foundAt": datetime.now(UTC).isoformat(timespec="milliseconds"), "reportedBy": reported_by,
        }
        self._put_once("defect", value["id"], validate_record(value, "escaped-defect"))
        return value

    def records(self) -> dict[str, list[dict[str, Any]]]:
        rows = self._db.execute("SELECT kind, body FROM records ORDER BY kind, id").fetchall()
        return {
            f"{kind}s": [json.loads(row["body"]) for row in rows if row["kind"] == kind]
            for kind in ("run", "review", "report", "defect")
        }


def gate_work(store: ScorecardStore, runs: list[dict[str, Any]], context_ref: tuple[str, str], policy: dict[str, Any]) -> dict[str, Any]:
    """The gate's answer for whatever model and skills made one piece of work."""
    records = store.records()
    known = {run["id"] for run in records["runs"]}
    records["runs"] += [
        run for run in runs
        if validate_record(run, "production-run")["id"] not in known and run["scope"]["customerId"] == store.customer_id
    ]
    made_by = next(
        (run for run in records["runs"] if context_ref in {(ref["id"], ref["revision"]) for ref in run["contextRefs"]}), None
    )
    now, answer = datetime.now(UTC), {"policy": {"id": policy["id"], "revision": policy["revision"]}}
    if made_by is None:
        return {**answer, "status": "insufficient_evidence", "reasons": [{"code": "unknown_version"}]}
    result = gate(records, version_of(made_by), policy=policy, now=now)
    return {**answer, "status": result["status"], "reasons": result["reasons"]}


def _lines(path: str) -> list[Any]:
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd) as file:
        return [json.loads(line) for line in file if line.strip()]


def _record(store: ScorecardStore, options: argparse.Namespace) -> Any:
    reports = read_private_json(options.reports, _MAX_FILE) if options.reports else None
    return store.record(
        outcomes=read_private_json(options.reviews, _MAX_FILE) if options.reviews else None,
        runs=_lines(options.runs) if options.runs else None,
        reports=reports["reports"] if reports else None,
    )


def _run(store: ScorecardStore, options: argparse.Namespace) -> Any:
    if options.command == "record":
        return _record(store, options)
    if options.command == "defect":
        return store.defect({"id": options.work, "revision": options.revision}, options.reported_by)
    policy = validate_record(read_private_json(options.policy), "scorecard-policy")
    if options.command == "gate-work":
        return gate_work(store, _lines(options.runs), (options.context, options.context_revision), policy)
    now, records = datetime.now(UTC), store.records()
    if options.command == "alerts":
        return alerts(records, policy=policy, now=now)
    cards = scorecards(records, policy=policy, now=now, since=_timestamp(options.since) if options.since else None)
    if options.command == "gate":
        return [gate(records, card, policy=policy, now=now) for card in cards if card["employeeId"] == options.employee]
    return cards


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="See how employees do on work that people reviewed")
    parser.add_argument("--store", required=True, help="a private folder for one customer")
    parser.add_argument("--customer", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    record = commands.add_parser("record", help="add exports; adding one twice changes nothing")
    record.add_argument("--reviews", help="what the review command `outcomes` wrote")
    record.add_argument("--runs", help="`service/runs.jsonl` in the service's state directory")
    record.add_argument("--reports", help="scorecard results of the same work")
    defect = commands.add_parser("defect", help="note a fault found in approved work")
    for name in ("--work", "--revision", "--reported-by"):
        defect.add_argument(name, required=True)
    for name, about in (
        ("show", "scorecards per employee, mode, model and skill versions"),
        ("alerts", "versions that got worse or left their limits"),
        ("gate", "whether the evidence supports each version of one employee"),
    ):
        command = commands.add_parser(name, help=about)
        command.add_argument("--policy", required=True, help="a private scorecard policy")
        command.add_argument("--since", help="start of the period, instead of the policy's window")
        if name == "gate":
            command.add_argument("--employee", required=True)
    work = commands.add_parser("gate-work", help="the gate's answer for the version that made one work")
    for name in ("--runs", "--policy", "--context", "--context-revision"):
        work.add_argument(name, required=True)
    options = parser.parse_args(arguments)
    store = None
    try:
        store = ScorecardStore(options.store, options.customer)
        result = _run(store, options)
        print(json.dumps(result, indent=2))
        return 2 if options.command == "alerts" and result else 0
    except (ContextError, EvaluationError) as error:
        print(f"Not done: {error.code}", file=sys.stderr)
    except (OSError, ValueError, KeyError, TypeError):
        print("Not done: a file is missing, unsafe or not in the expected form", file=sys.stderr)
    finally:
        if store is not None:
            store.close()
    return 1


if __name__ == "__main__":
    sys.exit(main())
