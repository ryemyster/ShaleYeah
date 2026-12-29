"""The shared service behind every entry point: turns, limits, cancellation and restart."""

import asyncio
import json
import sqlite3

import pytest
from service_fixture import JANE, OMAR, service

from shaleyeah_employee.service.conversations import ServiceError

TASK, SECOND = "task.reporter", "task.second"


async def finished(running, caller, task, text, **options):
    turn = await running.send(caller, task, text, **options)
    return await running.wait(caller, task, turn["turnId"], 20)


@pytest.mark.asyncio
async def test_turns_run_in_the_background_and_can_be_followed_step_by_step(tmp_path):
    running, _, audit = service(tmp_path)
    try:
        turn = await running.send(JANE, TASK, "check the log")
        assert turn["status"] == "running" and turn["reply"] is None
        steps = [item async for item in await running.events(JANE, TASK, turn["turnId"])]
        assert [number for number, _ in steps] == [1, 2, 3, 4]
        assert [step["type"] for _, step in steps] == ["tool", "tool", "message", "done"]
        assert steps[-1][1]["turn"]["reply"] == "The log starts at 0 FT."
        resumed = [item async for item in await running.events(JANE, TASK, turn["turnId"], after=3)]
        assert resumed == steps[3:], "a dropped connection continues where it stopped"
        assert [(event["operation"], event["decision"]) for event in audit] == [
            ("send", "allow"),
            ("events", "allow"),
            ("turn", "completed"),
            ("events", "allow"),
        ]
        assert "check the" not in json.dumps(audit), "the audit has identifiers, never the conversation"
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_two_people_on_two_tasks_run_together_and_never_see_each_other(tmp_path):
    running, host, audit = service(tmp_path)
    for worker in host.employees.values():
        worker.release = asyncio.Event()
    try:
        first = await running.send(JANE, TASK, "Jane's question")
        second = await running.send(OMAR, SECOND, "Omar's question")
        await asyncio.gather(*(worker.waiting.wait() for worker in host.employees.values()))
        for worker in host.employees.values():
            worker.release.set()
        assert (await running.wait(JANE, TASK, first["turnId"], 20))["reply"] == "Noted: Jane's question"
        assert (await running.wait(OMAR, SECOND, second["turnId"], 20))["reply"] == "Noted: Omar's question"
        assert [item["taskId"] for item in await running.tasks(JANE)] == [TASK]
        for attempt in (
            running.send(OMAR, TASK, "let me in"),
            running.status(OMAR, TASK),
            running.turn(OMAR, TASK, first["turnId"]),
            running.cancel(OMAR, TASK, first["turnId"]),
            running.reviews(OMAR, TASK),
        ):
            with pytest.raises(ServiceError, match="access_denied"):
                await attempt
        with pytest.raises(ServiceError, match="access_denied"):
            await running.events(OMAR, TASK, first["turnId"])
        with pytest.raises(ServiceError, match="not_found"):
            await running.turn(OMAR, SECOND, first["turnId"])
        assert sum(event["decision"] == "deny" for event in audit) == 6
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_task_takes_one_turn_at_a_time_and_a_retry_does_not_ask_twice(tmp_path):
    running, host, _ = service(tmp_path, max_running=1)
    worker = host.employees[TASK]
    worker.release = asyncio.Event()
    try:
        turn = await running.send(JANE, TASK, "slow", message_id="m-1")
        assert (await running.send(JANE, TASK, "slow", message_id="m-1"))["turnId"] == turn["turnId"]
        with pytest.raises(ServiceError, match="invalid_request"):
            await running.send(JANE, TASK, "something else", message_id="m-1")
        with pytest.raises(ServiceError, match="turn_in_progress"):
            await running.send(JANE, TASK, "another")
        with pytest.raises(ServiceError, match="service_busy"):
            await running.send(OMAR, SECOND, "too many")
        worker.release.set()
        await running.wait(JANE, TASK, turn["turnId"], 20)
        assert len(worker.requests) == 1
        for text in ("", "   ", "x" * 16_001, None):
            with pytest.raises(ServiceError, match="invalid_request"):
                await running.send(JANE, TASK, text)
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_running_turn_can_be_cancelled_and_the_task_stays_usable(tmp_path):
    running, host, audit = service(tmp_path)
    worker = host.employees[TASK]
    worker.release = asyncio.Event()
    try:
        turn = await running.send(JANE, TASK, "slow")
        await worker.waiting.wait()
        stopped = await running.cancel(JANE, TASK, turn["turnId"])
        assert (stopped["status"], stopped["reply"]) == ("cancelled", None)
        assert audit[-1]["decision"] == "cancelled"
        worker.release = None
        assert (await finished(running, JANE, TASK, "Still there?"))["status"] == "completed"
        assert (await running.cancel(JANE, TASK, turn["turnId"]))["status"] == "cancelled"
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_after_a_restart_the_conversation_continues_and_a_cut_off_turn_is_not_repeated(tmp_path):
    running, host, _ = service(tmp_path)
    kept = await finished(running, JANE, TASK, "Is the depth unit FT?")
    worker = host.employees[TASK]
    worker.release, worker.waiting = asyncio.Event(), asyncio.Event()
    cut = await running.send(JANE, TASK, "slow")
    await worker.waiting.wait()
    await running.close()
    worker.release = None
    asked = len(worker.requests)

    running, _, _ = service(tmp_path, host)
    try:
        status = await running.status(JANE, TASK)
        assert status["activeTurnId"] is None
        assert [(turn["turnId"], turn["status"]) for turn in status["turns"]] == [
            (kept["turnId"], "completed"),
            (cut["turnId"], "interrupted"),
        ]
        assert status["turns"][0]["reply"] == "Noted: Is the depth unit FT?"
        assert len(worker.requests) == asked, "an interrupted turn is never run again by itself"
        again = await finished(running, JANE, TASK, "what did I ask?")
        assert again["reply"] == "Before this you asked: Is the depth unit FT?"
        events = [step async for _, step in await running.events(JANE, TASK, kept["turnId"])]
        assert [step["type"] for step in events] == ["done"]
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_reviews_reach_the_person_without_any_grant(tmp_path):
    running, host, _ = service(tmp_path)
    try:
        result = await finished(running, JANE, TASK, "approve this for me")
        assert (result["status"], result["code"]) == ("review-required", "approval_required")
        assert host.employees[TASK].saved == []
        # A code alone is no answer for somebody who just approved the work in the chat.
        assert "Nothing was saved" in result["reply"] and "review system" in result["reply"]
        host.pending[0].update(state="approved", grantId="grant-private")
        reviews = await running.reviews(JANE, TASK)
        assert reviews == {
            "status": "available",
            "items": [{"reviewId": "review-1", "state": "approved", "packetDigest": "a" * 64}],
        }

        async def down(task_id):
            raise RuntimeError("https://private-host/reviews is down")

        host.reviews = down
        assert await running.reviews(JANE, TASK) == {"status": "unavailable", "items": []}
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_without_an_audit_record_nothing_runs(tmp_path):
    running, host, _ = service(tmp_path)

    async def broken(event):
        raise OSError("disk full")

    running.audit = broken
    try:
        with pytest.raises(ServiceError, match="unavailable"):
            await running.send(JANE, TASK, "hello")
        assert host.employees[TASK].requests == []
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_slow_turn_ends_at_the_time_limit_and_an_unknown_failure_stays_private(tmp_path):
    running, host, _ = service(tmp_path, turn_seconds=0.3)
    worker = host.employees[TASK]
    worker.release = asyncio.Event()
    try:
        late = await finished(running, JANE, TASK, "slow")
        assert (late["status"], late["code"]) == ("failed", "turn_timeout")

        async def broken(task_id):
            raise RuntimeError("/private/path and key material")

        host.open = broken
        result = await finished(running, JANE, TASK, "hello")
        assert (result["status"], result["code"], result["reply"]) == ("failed", "internal_error", None)
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_only_one_service_may_own_the_turn_records(tmp_path):
    running, *_ = service(tmp_path)
    try:
        with pytest.raises(ServiceError, match="unavailable"):
            service(tmp_path)
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_followers_always_see_the_end_even_if_access_or_storage_is_lost(tmp_path):
    running, host, _ = service(tmp_path)
    worker = host.employees[TASK]
    original = host.catalog

    async def revoked(task_id):
        raise ServiceError("access_denied")

    async def broken(task_id):
        raise OSError("/private/path")

    try:
        for failure, code in ((revoked, "access_denied"), (broken, "unavailable")):
            worker.release, worker.waiting = asyncio.Event(), asyncio.Event()
            turn = await running.send(JANE, TASK, "slow")
            following = asyncio.create_task(running.wait(JANE, TASK, turn["turnId"], 20))
            await worker.waiting.wait()
            host.catalog = failure
            worker.release.set()
            ended = await asyncio.wait_for(following, 10)
            assert (ended["status"], ended["reply"], ended["code"]) == ("completed", None, code)
            host.catalog = original
            assert (await running.turn(JANE, TASK, turn["turnId"]))["reply"] == "Noted: slow"

        def full(*_):
            raise sqlite3.OperationalError("database or disk is full")

        worker.release = None
        finish, running._ledger.finish = running._ledger.finish, full
        turn = await running.send(JANE, TASK, "hello")
        steps = [step async for _, step in await running.events(JANE, TASK, turn["turnId"])]
        assert steps[-1]["type"] == "done"
        assert (steps[-1]["turn"]["status"], steps[-1]["turn"]["code"]) == ("failed", "unavailable")
        running._ledger.finish = finish
        assert (await finished(running, JANE, TASK, "and now?"))["status"] == "completed"
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_cancelling_twice_or_while_a_turn_is_being_recorded_is_harmless(tmp_path):
    running, host, _ = service(tmp_path)
    worker = host.employees[TASK]
    worker.release = asyncio.Event()
    original, recording = host.catalog, asyncio.Event()

    opened = []

    async def slow(task_id):
        opened.append(task_id)
        if len(opened) == 2:  # The first is for the turn itself, the second for recording it.
            recording.set()
            await asyncio.sleep(0.2)
        return await original(task_id)

    try:
        turn = await running.send(JANE, TASK, "slow")
        await worker.waiting.wait()
        both = [running.cancel(JANE, TASK, turn["turnId"]) for _ in range(2)]
        assert [item["status"] for item in await asyncio.gather(*both)] == ["cancelled"] * 2
        worker.release = None
        host.catalog = slow
        turn = await running.send(JANE, TASK, "quick")
        await recording.wait()
        late = await running.cancel(JANE, TASK, turn["turnId"])
        assert (late["status"], late["reply"]) == ("completed", "Noted: quick")
    finally:
        await running.close()
