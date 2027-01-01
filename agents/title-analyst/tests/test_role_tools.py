import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import title_mcp

QUOTE = {
    "instrument_id": "instrument.one",
    "instrument_revision": "r2",
    "section_id": "part",
    "quote": "Café 🛢 LLC",
}
ITEM = {
    "question_id": "question.one",
    "kind": "question",
    "statement": "Who signed for the seller?",
    **QUOTE,
}
AGAIN = {**ITEM, "quote": "one half", "occurrence": 1}
PLACE = {"instrumentRef": {"id": "instrument.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {
    "questionId": "question.one",
    "kind": "question",
    "statement": "Who signed for the seller?",
    "citations": [
        {**PLACE, "quote": "Café 🛢 LLC"},
        {**PLACE, "quote": "one half", "occurrence": 1},
    ],
}
TASK = {"taskRef": {"id": "task.title", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"titleClearance": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_instrument_and_review_references(calls):
    tools = title_mcp.TitleAnalystTools(BACKEND)
    result = await tools.read_title_inputs("task.title", "r1")
    assert result["structuredContent"]["analysis"]["titleClearance"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_title_source("source.corpus", "r2", 20, 100)
    await tools.read_title_instrument("task.title", "r1", "instrument.one", "part", "r2", 0, 6)
    for view in (
        tools.examine_ownership,
        tools.trace_chain_of_title,
        tools.check_burdens,
        tools.analyze_lease,
    ):
        await view("task.title", "r1")
    await tools.draft_title_packet(
        "task.title", "r1", [ITEM, AGAIN], "r3"
    )
    await tools.title_review_status("review.title")
    await tools.title_review_status()
    await tools.record_title_packet("review.title", "b" * 64, "grant.title")
    assert [name for name, _ in calls] == [
        "read_title_inputs",
        "read_title_source",
        "read_title_instrument",
        "examine_ownership",
        "trace_chain_of_title",
        "check_burdens",
        "analyze_lease",
        "draft_title_packet",
        "get_review_status",
        "get_review_status",
        "record_title_packet",
    ]
    assert calls[1][1] == {
        "sourceRef": {"id": "source.corpus", "revision": "r2"},
        "offset": 20,
        "maxChars": 100,
    }
    assert calls[2][1] == {**TASK, **PLACE, "offset": 0, "maxChars": 6}
    assert calls[-4][1] == {
        **TASK,
        "observations": [WRITTEN],
        "revision": "r3",
    }
    assert calls[-1][1] == {
        "reviewId": "review.title",
        "packetDigest": "b" * 64,
        "grantId": "grant.title",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = title_mcp.TitleAnalystTools(BACKEND)
    wrong = {"question_id": "question.one", "kind": "verdict", "statement": "None", "quote": "one half"}
    for tool in (tools.draft_title_packet, tools.prepare_title_review):
        refused = await tool(
            "task.title", "r1", [ITEM, wrong]
        )
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "observations.1.kind" in answer["error"]
            and "observations.1.instrument_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_title_does_not_know_is_refused_and_not_dropped_without_a_word(calls):
    """Otherwise a model could believe that its approval or its share had been taken over."""
    tools = title_mcp.TitleAnalystTools(BACKEND)
    for forged in ({**ITEM, "titleClearance": True}, {**ITEM, "share": "1/2"}, {**ITEM, "sha256": "0"}):
        refused = await tools.prepare_title_review("task.title", "r1", [forged])
        assert refused["isError"] and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.title", "revision": "r2"}}
    draft = {"work": work, "title": {"titleClearance": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.title"}}
    receipt = {"reviewId": "review.title", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_title_packet" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = title_mcp.TitleAnalystTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_title_review(
        "task.title", "r1", [ITEM, AGAIN], "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, "observations": [WRITTEN], "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["title"] == draft["title"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.title-analyst"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "title": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = title_mcp.TitleAnalystTools(BACKEND)
    refused = await tools.prepare_title_review(
        "task.title", "r1", [ITEM]
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_title_packet"]


@pytest.mark.asyncio
async def test_an_approved_packet_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.title",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.title",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.title"))["state"] == "completed"
    assert calls == ["get_review_status", "record_title_packet"]


@pytest.mark.asyncio
async def test_a_packet_may_be_written_without_revisions_and_as_text(calls):
    """A small model lost count of the brackets when each observation held a list of quotes, and copied no revision."""
    tools = title_mcp.TitleAnalystTools(BACKEND)
    plain = {key: value for key, value in ITEM.items() if key != "instrument_revision"}
    for named in (plain, {**plain, "instrument_revision": "None"}):
        await tools.draft_title_packet("task.title", "r1", json.dumps([named]) + "}")
    expected = {**WRITTEN, "citations": [{**WRITTEN["citations"][0], "instrumentRef": {"id": "instrument.one"}}]}
    assert [arguments["observations"] for _, arguments in calls] == [[expected]] * 2


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["wrong_question_name", "wrong_instrument_name"])
async def test_a_wrong_name_leads_to_the_inputs_and_not_to_the_operator(monkeypatch, code):
    """A model guessed the questions, read four other results after the refusal, and gave up."""

    async def client(config, name, arguments, **kwargs):
        refusal = {"success": False, "error": "observation 1: ...", "blocker": {"code": code}}
        return {"isError": True, "structuredContent": refusal}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = title_mcp.TitleAnalystTools(BACKEND)
    for tool in (tools.draft_title_packet, tools.prepare_title_review):
        refused = (await tool("task.title", "r1", [ITEM]))["structuredContent"]
        assert "read_title_inputs" in refused["whatNow"] and "operator" not in refused["whatNow"]


@pytest.mark.asyncio
async def test_the_names_of_the_inputs_fit_a_packet_as_they_are(calls):
    """A model copied `questionId` from the inputs, was refused, and left it out in the next try."""
    tools = title_mcp.TitleAnalystTools(BACKEND)
    copied = {
        "questionId": ITEM["question_id"],
        "instrumentId": ITEM["instrument_id"],
        "sectionId": ITEM["section_id"],
        "revision": ITEM["instrument_revision"],
        **{key: ITEM[key] for key in ("kind", "statement", "quote")},
    }
    await tools.draft_title_packet("task.title", "r1", [copied])
    assert calls[0][1]["observations"] == [{**WRITTEN, "citations": WRITTEN["citations"][:1]}]
    refused = await tools.draft_title_packet("task.title", "r1", [{"kind": "observation"}])
    assert "read_title_inputs" in refused["structuredContent"]["whatNow"]
