"""Conversations with one employee: who may talk, one turn at a time, and what survives a restart.

The employee keeps its own model, context and review rules. This module never decides
professional questions and has no way to approve anything.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
import sqlite3
from collections import OrderedDict
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.production import validate_record

from ..answer_guard import PAUSED, shown
from ..audit import open_log
from ..context import ContextCatalog, ContextError
from ..native import EmployeeRuntime
from .ledger import TurnLedger

logger = logging.getLogger(__name__)
_MESSAGE_ID = re.compile(r"[A-Za-z0-9._:-]{1,128}")
_MAX_MESSAGE = 16_000
_KEPT_LOGS = 32
_REVIEW_FIELDS = ("reviewId", "state", "packetDigest", "expiresAt", "approver", "waitsForPerson")


class ServiceError(RuntimeError):
    """A refusal with a safe code. It never says whether someone else's task exists."""

    def __init__(self, code: str):
        self.code = code
        super().__init__("Request refused: " + code)


@dataclass(frozen=True)
class Caller:
    """An enrolled person, already authenticated by the entry point."""

    subject_id: str


class EmployeeHost(Protocol):
    """What a deployment supplies. Every check must read current policy, not a cached copy."""

    async def authorize(self, caller: Caller, task_id: str) -> None: ...
    async def tasks(self, caller: Caller) -> list[dict[str, Any]]: ...
    async def catalog(self, task_id: str) -> ContextCatalog: ...
    async def open(self, task_id: str) -> EmployeeRuntime: ...
    async def reviews(self, task_id: str) -> list[dict[str, Any]]: ...


@dataclass
class _Running:
    """The steps of one turn, for anyone who follows it or reconnects."""

    turn_id: str
    steps: list[dict[str, Any]] = field(default_factory=list)
    done: bool = False
    changed: asyncio.Condition = field(default_factory=asyncio.Condition)
    job: asyncio.Task | None = None
    working: bool = True

    def stop(self) -> None:
        """Stop the work once. After that the result is being recorded, which must finish."""
        if self.working and self.job:
            self.working = False
            self.job.cancel()

    async def publish(self, step: dict[str, Any]) -> None:
        async with self.changed:
            self.steps.append(step)
            self.done = step["type"] == "done"
            self.changed.notify_all()

    async def next_steps(self, after: int) -> list[dict[str, Any]]:
        async with self.changed:
            await self.changed.wait_for(lambda: len(self.steps) > after or self.done)
            return self.steps[after:]


def _answer(kept: dict[str, Any], mode: str) -> dict[str, Any]:
    """The stored answer as a person sees it, with what its check found for a client that shows it in its own way."""
    check = kept.get("check") if mode != "off" else None
    findings = [{name: item[name] for name in ("rule", "words")} for item in check["findings"]] if check else []
    return {
        "reply": shown(kept["reply"], check, mode),
        "answerCheck": {"status": check["status"], "findings": findings} if check else None,
    }


class EmployeeService:
    def __init__(
        self,
        host: EmployeeHost,
        directory: Path,
        *,
        audit: Callable[[dict[str, Any]], Awaitable[None]],
        max_running: int = 8,
        turn_seconds: float = 600,
    ):
        self.host, self.audit = host, audit
        self._max_running, self._turn_seconds = max_running, turn_seconds
        try:
            self._ledger = TurnLedger(directory)
            self._runs = open_log(Path(directory) / "runs.jsonl")
        except (ContextError, OSError):
            raise ServiceError("unavailable") from None
        self._active: dict[str, _Running] = {}
        self._logs: OrderedDict[str, _Running] = OrderedDict()
        self._closing = False

    # Permission and audit ---------------------------------------------------------------

    async def _record(self, decision: str, operation: str, caller: Caller, **details: Any) -> None:
        """Write before acting. Without a record, nothing happens."""
        event = {
            "kind": "employee-access",
            "decision": decision,
            "operation": operation,
            "subjectId": caller.subject_id,
            "taskId": None,
            "turnId": None,
            "code": None,
            **details,
        }
        try:
            await self.audit(event)
        except Exception:
            raise ServiceError("unavailable") from None

    async def _permit(self, caller: Caller, operation: str, task_id: str, turn_id=None) -> None:
        try:
            await self.host.authorize(caller, task_id)
        except Exception as error:
            code = error.code if isinstance(error, ServiceError) else "unavailable"
            await self._record("deny", operation, caller, turnId=turn_id, code=code)
            raise ServiceError(code) from None
        await self._record("allow", operation, caller, taskId=task_id, turnId=turn_id)

    # What a person can do ---------------------------------------------------------------

    async def tasks(self, caller: Caller) -> list[dict[str, Any]]:
        await self._record("allow", "tasks", caller)
        return await self.host.tasks(caller)

    async def send(
        self, caller: Caller, task_id: str, text: str, message_id: str | None = None
    ) -> dict[str, Any]:
        """Start a turn and return at once. The same `message_id` returns the same turn, so a
        client may safely retry after a lost answer."""
        await self._permit(caller, "send", task_id)
        if not isinstance(text, str) or not text.strip() or len(text) > _MAX_MESSAGE:
            raise ServiceError("invalid_request")
        if message_id is not None and not _MESSAGE_ID.fullmatch(message_id):
            raise ServiceError("invalid_request")
        # No await from here until the turn is registered, so two requests cannot both start one.
        if message_id and (known := self._ledger.by_message(task_id, message_id)):
            if known["digest"] != TurnLedger.digest(caller.subject_id, text):
                raise ServiceError("invalid_request")
            return await self._view(known)
        if task_id in self._active:
            raise ServiceError("turn_in_progress")
        if len(self._active) >= self._max_running or self._closing:
            raise ServiceError("service_busy")
        turn = self._ledger.start(task_id, caller.subject_id, text, message_id)
        running = _Running(turn["turnId"])
        self._active[task_id] = self._logs[turn["turnId"]] = running
        while len(self._logs) > _KEPT_LOGS:
            self._logs.popitem(last=False)
        running.job = asyncio.create_task(self._run(running, caller, task_id, text))
        return await self._view(turn)

    async def turn(self, caller: Caller, task_id: str, turn_id: str) -> dict[str, Any]:
        await self._permit(caller, "turn-status", task_id, turn_id)
        return await self._view(self._find(task_id, turn_id))

    async def wait(
        self, caller: Caller, task_id: str, turn_id: str, seconds: float
    ) -> dict[str, Any]:
        """The turn as soon as it ends, or as it stands after `seconds`."""
        running = self._logs.get(turn_id)
        if running and not running.done:
            with contextlib.suppress(TimeoutError):
                async with asyncio.timeout(seconds), running.changed:
                    await running.changed.wait_for(lambda: running.done)
        return await self.turn(caller, task_id, turn_id)

    async def status(self, caller: Caller, task_id: str) -> dict[str, Any]:
        await self._permit(caller, "status", task_id)
        running = self._active.get(task_id)
        return {
            "taskId": task_id,
            "activeTurnId": running.turn_id if running else None,
            "turns": [await self._view(turn) for turn in self._ledger.recent(task_id)],
        }

    async def cancel(self, caller: Caller, task_id: str, turn_id: str) -> dict[str, Any]:
        await self._permit(caller, "cancel", task_id, turn_id)
        turn = self._find(task_id, turn_id)
        running = self._active.get(task_id)
        if turn["status"] == "running" and running and running.job:
            running.stop()
            await asyncio.wait([running.job])
        return await self._view(self._find(task_id, turn_id))

    async def reviews(self, caller: Caller, task_id: str) -> dict[str, Any]:
        """Reviews that wait for, or have, a reviewer's decision. Grants are left out: only the
        employee's own backend connection may use one."""
        await self._permit(caller, "reviews", task_id)
        try:
            items = await self.host.reviews(task_id)
        except Exception:
            return {"status": "unavailable", "items": []}
        shown = [{name: item[name] for name in _REVIEW_FIELDS if name in item} for item in items]
        return {"status": "available", "items": shown}

    async def events(
        self, caller: Caller, task_id: str, turn_id: str, after: int = 0
    ) -> AsyncIterator[tuple[int, dict[str, Any]]]:
        """Numbered steps of a turn. Pass the last number seen to continue after a lost
        connection. Permission is checked now, and again before every step."""
        await self._permit(caller, "events", task_id, turn_id)
        return self._steps(caller, task_id, self._find(task_id, turn_id), after)

    async def _steps(self, caller: Caller, task_id: str, turn: dict[str, Any], after: int):
        running = self._logs.get(turn["turnId"])
        if running is None:
            yield 1, {"type": "done", "turn": await self._view(turn)}
            return
        while True:
            steps = await running.next_steps(after)
            for step in steps:
                await self.host.authorize(caller, task_id)
                after += 1
                yield after, step
            if running.done and after >= len(running.steps):
                return

    async def close(self) -> None:
        """Stop running turns. They are recorded as interrupted and are not run again."""
        self._closing = True
        for running in self._active.values():
            running.stop()
        jobs = [running.job for running in self._active.values() if running.job]
        if jobs:
            await asyncio.wait(jobs)
        self.release()

    def release(self) -> None:
        """Give up the turn records, for a service that never started or has stopped."""
        self._ledger.close()

    # One turn ---------------------------------------------------------------------------

    def _find(self, task_id: str, turn_id: str) -> dict[str, Any]:
        turn = self._ledger.by_id(task_id, turn_id)
        if turn is None:
            raise ServiceError("not_found")
        return turn

    async def _run(self, running: _Running, caller: Caller, task_id: str, text: str) -> None:
        result = {"status": "failed", "code": "internal_error", "turnRef": None}
        observed = None
        try:
            async with asyncio.timeout(self._turn_seconds):
                runtime = await self.host.open(task_id)
                try:
                    result = await runtime.converse(
                        text, subject_id=caller.subject_id, on_progress=running.publish
                    )
                finally:
                    observed = runtime.observed()
                    await runtime.close()
        except asyncio.CancelledError:
            status = "interrupted" if self._closing else "cancelled"
            result = {**result, "status": status, "code": status}
        except TimeoutError:
            result["code"] = "turn_timeout"
        except (ContextError, ServiceError) as error:
            result["code"] = error.code
        except Exception as error:
            # The type is enough to find the cause; a message could hold a path or a key.
            logger.error("Employee turn failed: %s", type(error).__name__)
        running.working = False
        await self._settle(running, caller, task_id, {**result, "observed": observed})

    async def _settle(self, running: _Running, caller: Caller, task_id: str, result: dict) -> None:
        """Record how the turn ended and tell everyone who follows it, whatever else fails."""
        ended = {"turnId": running.turn_id, "taskId": task_id, "status": "failed",
                 "code": "unavailable", "startedAt": None, "endedAt": None, "reply": None}
        try:
            turn = self._ledger.finish(
                running.turn_id, result["status"], result["code"], result["turnRef"]
            )
            self._keep_run(turn, result["observed"])
            ended = await self._view(turn)
            await self._record_check(ended, caller, task_id)
        except sqlite3.Error:
            logger.error("The end of a turn could not be recorded")
        self._active.pop(task_id, None)
        with contextlib.suppress(ServiceError):
            # The turn is over either way; a missing record blocks the next request instead.
            await self._record(
                ended["status"], "turn", caller,
                taskId=task_id, turnId=running.turn_id, code=ended["code"],
            )
        await running.publish({"type": "done", "turn": ended})

    async def _record_check(self, turn: dict[str, Any], caller: Caller, task_id: str) -> None:
        """The audit says that the check found something, by the names of its rules and without the words."""
        check = turn["answerCheck"]
        if check and check["status"] != "supported":
            rules = sorted({item["rule"] for item in check["findings"]})
            with contextlib.suppress(ServiceError):
                await self._record(
                    check["status"], "answer-check", caller, taskId=task_id, turnId=turn["turnId"], rules=rules
                )

    def _keep_run(self, turn: dict[str, Any], observed: dict[str, Any] | None) -> None:
        """Record which model and skills a turn used, so that reviewed work can be scored by
        version. Without it, that work counts as unattributed; it never blocks the turn."""
        if observed is None:
            return
        run = {
            "version": "0.1.0", "kind": "production-run", "id": turn["turnId"], **observed,
            "mode": "conversational", "status": turn["status"],
            "startedAt": turn["startedAt"], "endedAt": turn["endedAt"],
        }
        try:
            self._runs(validate_record(run, "production-run"))
        except (OSError, EvaluationError):
            logger.error("The run of a turn could not be recorded")

    async def _view(self, turn: dict[str, Any]) -> dict[str, Any]:
        """A turn as the caller may see it now. The answer is read back from the context
        catalog, so it is gone when the right to its evidence is gone."""
        view = {name: turn[name] for name in ("turnId", "status", "code", "startedAt", "endedAt")}
        view.update(taskId=turn["taskId"], reply=PAUSED if turn["status"] == "review-required" else None, answerCheck=None)
        if turn["turnRef"]:
            try:
                catalog = await self.host.catalog(turn["taskId"])
                try:
                    kept = await catalog.read_turn(turn["turnRef"])
                    view.update(_answer(kept, getattr(self.host, "answer_check", "mark")))
                finally:
                    await catalog.close()
            except (ContextError, ServiceError) as error:
                view["code"] = error.code
            except Exception as error:
                logger.error("An answer could not be read: %s", type(error).__name__)
                view["code"] = "unavailable"
        return view
