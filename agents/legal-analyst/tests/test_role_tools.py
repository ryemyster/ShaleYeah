import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig

from app import legal_mcp

QUOTE = {
    "document_id": "document.one",
    "document_revision": "r2",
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
PLACE = {"documentRef": {"id": "document.one", "revision": "r2"}, "sectionId": "part"}
WRITTEN = {
    "questionId": "question.one",
    "kind": "question",
    "statement": "Who signed for the seller?",
    "citations": [
        {**PLACE, "quote": "Café 🛢 LLC"},
        {**PLACE, "quote": "one half", "occurrence": 1},
    ],
}
TASK = {"taskRef": {"id": "task.legal", "revision": "r1"}}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to the server, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **kwargs):
        made.append((name, arguments))
        payload = {"success": True, "analysis": {"legalClearance": False}}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_preserve_task_document_and_review_references(calls):
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    result = await tools.read_legal_inputs("task.legal", "r1")
    assert result["structuredContent"]["analysis"]["legalClearance"] is False
    assert "content" not in result, "the same packet a second time, as text"
    await tools.read_legal_source("source.corpus", "r2", 20, 100)
    await tools.read_legal_provision("task.legal", "r1", "document.one", "part", "r2", 0, 6)
    place = {"document_id": "document.one", "document_revision": "r2", "section_id": "part"}
    await tools.compare_legal_sources("task.legal", "r1", [place])
    await tools.draft_legal_memo(
        "task.legal", "r1", [ITEM, AGAIN], "r3"
    )
    await tools.legal_review_status("review.legal")
    await tools.legal_review_status()
    await tools.record_legal_memo("review.legal", "b" * 64, "grant.legal")
    assert [name for name, _ in calls] == [
        "read_legal_inputs",
        "read_legal_source",
        "read_legal_provision",
        "compare_legal_sources",
        "draft_legal_memo",
        "get_review_status",
        "get_review_status",
        "record_legal_memo",
    ]
    assert calls[1][1] == {
        "sourceRef": {"id": "source.corpus", "revision": "r2"},
        "offset": 20,
        "maxChars": 100,
    }
    assert calls[2][1] == {**TASK, **PLACE, "offset": 0, "maxChars": 6}
    assert calls[-4][1] == {
        **TASK,
        "issues": [WRITTEN],
        "revision": "r3",
    }
    assert calls[-1][1] == {
        "reviewId": "review.legal",
        "packetDigest": "b" * 64,
        "grantId": "grant.legal",
    }


@pytest.mark.asyncio
async def test_a_finding_that_does_not_fit_is_explained_before_the_server_is_asked(calls):
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    wrong = {"question_id": "question.one", "kind": "verdict", "statement": "None", "quote": "one half"}
    for tool in (tools.draft_legal_memo, tools.prepare_legal_review):
        refused = await tool("task.legal", "r1", [ITEM, wrong])
        answer = refused["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert (
            "issues.1.kind" in answer["error"]
            and "issues.1.document_id" in answer["error"]
        )
    assert calls == []


@pytest.mark.asyncio
async def test_a_field_that_legal_does_not_know_is_refused_and_not_dropped_without_a_word(calls):
    """Otherwise a model could believe that its approval or its reading of the law had been taken over."""
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    for forged in ({**ITEM, "legalClearance": True}, {**ITEM, "applies": True}, {**ITEM, "sha256": "0"}):
        refused = await tools.prepare_legal_review("task.legal", "r1", [forged])
        assert refused["isError"] and "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_the_servers_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.legal", "revision": "r2"}}
    draft = {"work": work, "legal": {"legalClearance": False}, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest", "scope": {"employeeId": "employee.legal"}}
    receipt = {"reviewId": "review.legal", "state": "awaiting-review"}
    recorded, calls = [], []

    class Hooks:
        async def review_context(self, actual_work):
            assert actual_work == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **kwargs):
        calls.append((name, arguments))
        analysis = draft if name == "draft_legal_memo" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = legal_mcp.LegalAnalystTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_legal_review(
        "task.legal", "r1", [ITEM, AGAIN], "r2", "a" * 64
    )
    (_, drafted), (_, submitted) = calls
    assert drafted == {**TASK, "issues": [WRITTEN], "revision": "r2"}
    assert submitted["expectedHead"] == "a" * 64
    candidate = submitted["candidate"]
    assert candidate["work"] == work and candidate["legal"] == draft["legal"]
    assert candidate["context"] == manifest
    assert candidate["evaluations"][0]["id"] == "eval.legal-analyst"
    assert recorded == [receipt]


@pytest.mark.asyncio
async def test_a_blocked_draft_is_not_submitted(monkeypatch):
    calls = []

    async def client(config, name, arguments, **kwargs):
        calls.append(name)
        work = {"status": "blocked", "blockers": [{"code": "missing_input"}]}
        analysis = {"work": work, "legal": {}}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    refused = await tools.prepare_legal_review(
        "task.legal", "r1", [ITEM]
    )
    assert refused["structuredContent"]["blocker"]["code"] == "work_blocked"
    assert calls == ["draft_legal_memo"]


@pytest.mark.asyncio
async def test_an_approved_memo_is_recorded_once_through_the_shared_supervisor():
    from app.review_supervision import ReviewSupervisor

    calls = []

    async def client(config, name, args):
        calls.append(name)
        approved = {
            "reviewId": "review.legal",
            "state": "approved",
            "packetDigest": "a" * 64,
            "grantId": "grant.legal",
        }
        value = approved if name == "get_review_status" else {"stored": True}
        return {"structuredContent": {"success": True, "analysis": value}}

    supervisor = ReviewSupervisor(BACKEND, client=client)
    assert (await supervisor.resume("review.legal"))["state"] == "completed"
    assert calls == ["get_review_status", "record_legal_memo"]


@pytest.mark.asyncio
async def test_a_memo_may_be_written_without_revisions_and_with_the_names_of_the_inputs(calls):
    """A model copies `questionId` from the inputs, sends the list as text, and leaves the revision out."""
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    copied = {
        "questionId": "question.one",
        "kind": "question",
        "statement": "Who signed for the seller?",
        "documentId": "document.one",
        "sectionId": "part",
        "quote": "one half",
    }
    for issues in ([copied], json.dumps([copied])):
        await tools.draft_legal_memo("task.legal", "r1", issues)
        sent = calls[-1][1]["issues"][0]
        assert sent["questionId"] == "question.one"
        place = {"documentRef": {"id": "document.one"}, "sectionId": "part"}
        assert sent["citations"] == [{**place, "quote": "one half"}]
    await tools.compare_legal_sources("task.legal", "r1")
    assert calls[-1][1] == TASK, "without names, Legal takes the declared conflicts"


@pytest.mark.asyncio
async def test_both_sides_of_a_conflict_become_one_issue(calls):
    """A model writes one entry for each side, each with its own statement. Legal refused both as half a conflict."""
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    one = {**ITEM, "kind": "conflict", "statement": "The agreement says 30 days."}
    other = {**AGAIN, "kind": "conflict", "statement": "The amendment says 45 days."}
    await tools.draft_legal_memo("task.legal", "r1", [one, ITEM, other])
    conflict, question = calls[-1][1]["issues"]
    assert conflict["statement"] == "The agreement says 30 days. The amendment says 45 days."
    assert [quote["quote"] for quote in conflict["citations"]] == ["Café 🛢 LLC", "one half"]
    assert question["kind"] == "question" and len(question["citations"]) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("code", "said"),
    [
        ("wrong_document_name", "no document is missing"),
        ("wrong_question_name", "no document is missing"),
        ("memo_not_complete", "call the tool again now"),
        ("section_does_not_apply", "call the tool again now"),
    ],
)
async def test_a_refusal_says_that_the_employee_can_correct_it(monkeypatch, code, said):
    async def client(config, name, arguments, **kwargs):
        payload = {"success": False, "blocker": {"code": code}, "error": "issue 1: a name"}
        return {"isError": True, "structuredContent": payload}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = legal_mcp.LegalAnalystTools(BACKEND)
    for tool in (tools.draft_legal_memo, tools.prepare_legal_review):
        refused = (await tool("task.legal", "r1", [ITEM]))["structuredContent"]
        assert said in refused["whatNow"] and refused["error"] == "issue 1: a name"
