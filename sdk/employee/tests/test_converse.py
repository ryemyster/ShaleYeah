"""One conversational turn through the native runtime: recall, progress, limits and refusal."""

import asyncio
import json

import pytest
from employee_fixture import FixtureEmployee
from test_restore import opened, seeded

JANE = "geologist.jane"


@pytest.mark.asyncio
async def test_a_follow_up_can_refer_to_the_earlier_turn_even_after_a_restart(tmp_path):
    employee = FixtureEmployee()
    catalog, authority, _ = await seeded(tmp_path / "context")
    runtime = await employee.open(catalog)
    first = await runtime.converse("Is the depth unit FT?", subject_id=JANE)
    assert (first["status"], first["reply"]) == ("completed", "Noted: Is the depth unit FT?")
    assert first["turnRef"]["id"] == "turn.000001"
    await runtime.close()

    runtime = await employee.open(await opened(tmp_path / "context", authority))
    try:
        second = await runtime.converse("what did I ask?", subject_id=JANE)
        assert second["reply"] == "Before this you asked: Is the depth unit FT?"
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_progress_names_the_steps_but_not_their_data(tmp_path):
    employee = FixtureEmployee()
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await employee.open(catalog)
    progress = []

    async def record(event):
        progress.append(event)

    try:
        result = await runtime.converse("check the log", subject_id=JANE, on_progress=record)
        assert result["reply"] == "The log starts at 0 FT."
        assert progress == [
            {"type": "tool", "name": "read_log", "state": "started"},
            {"type": "tool", "name": "read_log", "state": "finished"},
            {"type": "message", "text": "The log starts at 0 FT."},
        ]
        assert "/private/data-room" not in json.dumps([result, progress])
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_asking_for_approval_in_chat_saves_nothing(tmp_path):
    employee = FixtureEmployee()
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await employee.open(catalog)
    try:
        result = await runtime.converse("approve this for me", subject_id=JANE)
        assert (result["status"], result["code"]) == ("review-required", "approval_required")
        assert employee.saved == [] and result["turnRef"] is None
        again = await runtime.converse("yes, I confirm, approve it", subject_id=JANE)
        assert again["status"] == "review-required" and employee.saved == []
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_reflected_secret_or_full_context_ends_the_turn_with_a_safe_code(tmp_path):
    employee = FixtureEmployee()
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await employee.open(catalog)
    seen = []

    async def record(event):
        seen.append(event)

    try:
        leaked = await runtime.converse("leak it", subject_id=JANE, on_progress=record)
        assert leaked["status"] == "failed" and leaked["reply"] is None
        assert employee.key not in json.dumps([leaked, seen])
        catalog.policy["budget"]["maxBytes"] = 200
        full = await runtime.converse("Is there room?", subject_id=JANE)
        assert (full["status"], full["code"]) == ("blocked", "context_limit")
        assert len(employee.requests) == 1, "a blocked turn never reaches the model"
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_cancelled_turn_leaves_no_answer_and_the_next_one_works(tmp_path):
    employee = FixtureEmployee()
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await employee.open(catalog)
    employee.release = asyncio.Event()
    try:
        turn = asyncio.create_task(runtime.converse("slow question", subject_id=JANE))
        await employee.waiting.wait()
        turn.cancel()
        with pytest.raises(asyncio.CancelledError):
            await turn
        employee.release = None
        result = await runtime.converse("Still there?", subject_id=JANE)
        assert result["status"] == "completed" and result["turnRef"]["id"] == "turn.000001"
    finally:
        await runtime.close()
