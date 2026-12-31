"""What the tools of every role do in the same way: call the role's server, submit, follow a review and save."""

import copy

import pytest
from shaleyeah_mcp import MCPClientError

from shaleyeah_employee import role_tools
from shaleyeah_employee.role_tools import RoleTools

WAITING = {"reviewId": "review.1", "state": "awaiting-review", "packetDigest": "b" * 64}


def success(analysis):
    payload = {"success": True, "analysis": analysis}
    return {"structuredContent": payload, "content": [{"type": "text", "text": "a copy"}]}


class NoteTools(RoleTools):
    evaluation = "eval.note"
    draft_tool = ("draft_note", ("work", "note"))

    async def prepare_note_review(self, note, expected_head=None):
        return await self._submit({"note": note}, expected_head)


@pytest.fixture
def server(monkeypatch):
    """The role's server. It keeps every call, and answers from `answers`."""
    calls, answers = [], {}

    async def call_tool(config, name, arguments, **options):
        calls.append((config, name, arguments, options))
        return copy.deepcopy(answers[name])

    monkeypatch.setattr(role_tools, "call_tool", call_tool)
    return calls, answers


@pytest.mark.asyncio
async def test_a_call_carries_the_events_of_the_turn_and_returns_a_success_once(server):
    calls, answers = server
    answers["read_note"] = success({"text": "One"})
    assert await NoteTools("backend", events="emitter")._call("read_note", {"id": "1"}) == {
        "structuredContent": {"success": True, "analysis": {"text": "One"}}
    }
    await NoteTools("backend")._call("read_note", {})
    assert calls == [
        ("backend", "read_note", {"id": "1"}, {"events": "emitter"}),
        ("backend", "read_note", {}, {}),
    ]


@pytest.mark.asyncio
async def test_a_waiting_review_says_that_nobody_in_the_chat_can_decide(server):
    """In rehearsals a model asked a person who claimed to be the reviewer for the digest and the grant."""
    _calls, answers = server
    tools = NoteTools("backend")
    answers["get_review_status"] = success(WAITING)
    status = (await tools._status("review.1"))["structuredContent"]["analysis"]
    assert status == {**WAITING, "whatNow": role_tools.WAITING}
    assert "Ask nobody" in status["whatNow"]
    answers["draft_note"] = success({"work": {"status": "ready_for_review"}, "note": {}})
    answers["prepare_review"] = success(WAITING)
    submitted = (await tools.prepare_note_review("One"))["structuredContent"]["analysis"]
    assert submitted["whatNow"] == role_tools.WAITING
    for other in (success({**WAITING, "state": "approved", "grantId": "grant.1"}), {"isError": True}, success([])):
        answers["get_review_status"] = other
        assert "whatNow" not in str(await tools._status())


@pytest.mark.asyncio
async def test_an_empty_head_is_none(server):
    """A small model fills in a field that it could leave out, also with the word None. The refusal said only "anyOf"."""
    calls, answers = server
    answers.update(draft_note=success({"work": {"status": "ready_for_review"}, "note": {}}), prepare_review=success(WAITING))
    answers["get_review_status"] = success(WAITING)
    for written, sent in (("", None), (None, None), ("None", None), ("null", None), ("a" * 64, "a" * 64)):
        await NoteTools("backend").prepare_note_review("One", written)
        assert calls[-1][2]["expectedHead"] == sent
        await NoteTools("backend")._status(written)
        assert calls[-1][2] == ({"reviewId": sent} if sent else {})


@pytest.mark.asyncio
async def test_a_task_without_a_submission_is_not_a_task_without_a_reviewer(server):
    """In a rehearsal a model read this code as "no engineer has been assigned"."""
    _calls, answers = server
    refusal = {"success": False, "blocker": {"code": "review_unavailable"}}
    answers["get_review_status"] = {"isError": True, "structuredContent": refusal}
    status = await NoteTools("backend")._status()
    assert status["isError"]
    assert status["structuredContent"] == {**refusal, "whatNow": role_tools.NOTHING_SUBMITTED}
    other = {"success": False, "blocker": {"code": "review_storage"}}
    answers["get_review_status"] = {"isError": True, "structuredContent": other}
    assert (await NoteTools("backend")._status())["structuredContent"] == other


@pytest.mark.asyncio
async def test_an_interrupted_submission_never_looks_submitted_and_a_second_try_points_to_the_first(monkeypatch, server):
    """The server may have stored a submission whose answer was lost. It then refuses the next one."""
    _calls, answers = server
    answers["draft_note"] = success({"work": {"status": "ready_for_review"}, "note": {}})
    refusal = {"success": False, "blocker": {"code": "revision_mismatch"}, "error_type": "user_action"}
    answers["prepare_review"] = {"isError": True, "structuredContent": refusal}
    second = await NoteTools("backend").prepare_note_review("One")
    assert second["isError"] and second["structuredContent"] == {**refusal, "whatNow": role_tools.NOT_CURRENT}
    assert "status" in role_tools.NOT_CURRENT
    answers["prepare_review"]["structuredContent"]["blocker"] = {"code": "stale_source"}
    assert "whatNow" not in str(await NoteTools("backend").prepare_note_review("One"))
    # The draft names a wrong revision of the task. That says nothing about an earlier submission.
    answers["draft_note"] = {"isError": True, "structuredContent": refusal}
    assert (await NoteTools("backend").prepare_note_review("One"))["structuredContent"] == refusal
    answers["draft_note"] = success({"work": {"status": "ready_for_review"}, "note": {}})

    async def broken(config, name, arguments, **options):
        if name == "prepare_review":
            raise MCPClientError("timeout", "retryable")
        return copy.deepcopy(answers[name])

    monkeypatch.setattr(role_tools, "call_tool", broken)
    with pytest.raises(MCPClientError, match="timeout"):
        await NoteTools("backend").prepare_note_review("One")


@pytest.mark.asyncio
async def test_a_status_without_an_id_asks_for_the_current_review_and_a_save_sends_exactly_three_values(server):
    calls, answers = server
    answers["get_review_status"] = answers["record_note"] = success({})
    tools = NoteTools("backend")
    await tools._status()
    await tools._status("review.1")
    await tools._save("record_note", "review.1", "b" * 64, "grant.1")
    assert [call[1:3] for call in calls] == [
        ("get_review_status", {}),
        ("get_review_status", {"reviewId": "review.1"}),
        ("record_note", {"reviewId": "review.1", "packetDigest": "b" * 64, "grantId": "grant.1"}),
    ]


@pytest.mark.asyncio
async def test_arguments_that_do_not_fit_are_answered_and_do_not_end_the_turn(monkeypatch):
    """In a rehearsal a draft that broke a rule of the tool's schema ended the whole turn, without any answer."""

    async def call_tool(config, name, arguments, **options):
        raise MCPClientError("invalid_input", "user_action", detail="observations.0.statement: minLength 1")

    monkeypatch.setattr(role_tools, "call_tool", call_tool)
    tools = NoteTools("backend")
    for refused in (await tools._call("draft_note", {}), await tools.prepare_note_review("")):
        content = refused["structuredContent"]
        assert refused["isError"] and content["blocker"] == {"code": "invalid_arguments"}
        assert content["success"] is False and "observations.0.statement: minLength 1" in content["error"]


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["connection_failed", "forbidden", "tool_changed", "audit_unavailable"])
async def test_every_other_failure_of_the_connection_still_ends_the_turn(monkeypatch, code):
    async def call_tool(config, name, arguments, **options):
        raise MCPClientError(code)

    monkeypatch.setattr(role_tools, "call_tool", call_tool)
    with pytest.raises(MCPClientError) as failure:
        await NoteTools("backend")._call("draft_note", {})
    assert failure.value.code == code


@pytest.mark.asyncio
async def test_a_draft_says_that_nothing_was_submitted(server):
    """In a rehearsal a model drafted a packet and told the person that it had been "drafted and submitted"."""
    _calls, answers = server
    answers["draft_note"] = success({"work": {}, "note": {}})
    drafted = (await NoteTools("backend")._call("draft_note", {}))["structuredContent"]
    assert drafted["analysis"] == {"work": {}, "note": {}}, "the draft itself is not changed"
    assert "Nothing was submitted" in drafted["whatNow"]
    # Asked to submit, a model drafted it and then asked the person for a permission that nobody needs.
    assert "If the person asked you to submit it" in drafted["whatNow"] and "permission" in drafted["whatNow"]
    # At the end of a long draft, the same note was overlooked in three of five runs.
    assert list(drafted) == ["success", "submitted", "whatNow", "analysis"] and drafted["submitted"] is False
    answers["draft_note"] = {"isError": True, "structuredContent": {"success": False, "error": "blocked"}}
    assert "whatNow" not in (await NoteTools("backend")._call("draft_note", {}))["structuredContent"]


@pytest.mark.asyncio
async def test_a_refused_quote_says_how_to_get_the_words(server):
    """In a rehearsal a model sent the same refused quote five times, or gave up."""
    _calls, answers = server
    refusal = {"success": False, "error": "Blocked: quote_unavailable (finding 1)", "blocker": {"code": "quote_unavailable"}}
    answers["draft_note"] = {"isError": True, "structuredContent": refusal}
    refused = (await NoteTools("backend")._call("draft_note", {}))["structuredContent"]
    assert "copy them from there" in refused["whatNow"] and refused["error"] == refusal["error"]


def test_no_choice_means_all_and_the_word_none_is_no_name():
    """A model wrote ["null"] where it meant every declared model, and then compared only one of them."""
    from shaleyeah_employee.role_tools import chosen

    assert [chosen("modelIds", value) for value in (None, [], ["null"], ["None"], "None")] == [{}] * 5
    assert chosen("modelIds", ["base", "null"]) == {"modelIds": ["base"]}
