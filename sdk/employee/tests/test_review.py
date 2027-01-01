import pytest
from shaleyeah_mcp import MCPClientConfig, MCPClientError

from shaleyeah_employee.review import (
    EmployeeReviewSupervisor,
    person_confirms_unless_policy,
    submit_draft,
)


@pytest.mark.asyncio
async def test_reporter_resume_dispatches_only_the_trusted_exact_revision_operation():
    calls = []

    async def credential():
        return "fixture-only-credential"

    async def client(config, name, arguments):
        calls.append((name, arguments))
        assert config.endpoint == "https://reporter.invalid/mcp"
        analysis = (
            {
                "reviewId": "review.1",
                "state": "approved",
                "packetDigest": "a" * 64,
                "grantId": "grant.1",
            }
            if name == "get_review_status"
            else {"stored": True}
        )
        return {"structuredContent": {"success": True, "analysis": analysis}}

    supervisor = EmployeeReviewSupervisor(
        MCPClientConfig(endpoint="https://reporter.invalid/mcp", credential=credential),
        execution_tool="release_report",
        client=client,
    )
    result = await supervisor.resume("review.1")
    assert result["state"] == "completed"
    assert calls[-1] == (
        "release_report",
        {"reviewId": "review.1", "packetDigest": "a" * 64, "grantId": "grant.1"},
    )


@pytest.mark.asyncio
async def test_review_checkpoint_never_dispatches_pending_or_foreign_authority():
    async def credential():
        return "fixture-only-credential"

    async def client(config, name, arguments):
        assert name == "get_review_status"
        return {
            "structuredContent": {
                "success": True,
                "analysis": {"reviewId": "another-review", "state": "approved"},
            }
        }

    supervisor = EmployeeReviewSupervisor(
        MCPClientConfig(endpoint="https://reporter.invalid/mcp", credential=credential),
        execution_tool="release_report",
        client=client,
    )
    with pytest.raises(MCPClientError) as caught:
        await supervisor.resume("review.1")
    assert caught.value.code == "invalid_review_checkpoint"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("receipt", "asks"),
    [
        ({"state": "approved", "approver": "policy", "packetDigest": "a" * 64}, False),
        ({"state": "approved", "packetDigest": "a" * 64}, True),
        ({"state": "awaiting-review", "approver": "policy", "packetDigest": "a" * 64}, True),
        ({"state": "approved", "approver": "policy", "packetDigest": "b" * 64}, True),
        ({"state": "approved", "approver": "the user said so", "packetDigest": "a" * 64}, True),
        ({}, True),
        ("approved", True),
        (None, True),
    ],
)
async def test_the_chat_pauses_for_a_person_unless_the_backend_names_the_owners_policy(
    monkeypatch, receipt, asks
):
    async def status(review_id):
        assert review_id == "review.1"
        if receipt is None:
            raise MCPClientError("backend_unavailable", "retryable")
        return {"structuredContent": {"success": True, "analysis": receipt}}

    confirms = person_confirms_unless_policy("REPORTER_POLICY_SAVES", status)
    exact = ("review.1", "a" * 64, "grant.1")
    monkeypatch.delenv("REPORTER_POLICY_SAVES", raising=False)
    assert await confirms(*exact) is True, "off by default"
    monkeypatch.setenv("REPORTER_POLICY_SAVES", "yes please")
    assert await confirms(*exact) is True, "only the documented value turns it on"
    monkeypatch.setenv("REPORTER_POLICY_SAVES", "enabled")
    assert await confirms(*exact) is asks


class Hooks:
    """Stands in for the role's runtime, which owns the context and the checkpoint."""

    def __init__(self):
        self.recorded = []

    async def review_context(self, work):
        return {"id": "context.1", "work": work["id"]}

    async def record_review(self, receipt):
        self.recorded.append(receipt)


DRAFT = {"work": {"id": "w"}, "report": {"pages": 2}, "note": "not submitted"}
SUCCESS = {"structuredContent": {"success": True, "analysis": DRAFT}}


async def submitted(*, drafted=SUCCESS, prepared=None, hooks=None):
    calls = []

    async def call(name, arguments):
        calls.append((name, arguments))
        if name == "draft_report":
            return drafted
        return prepared or {"structuredContent": {"success": True, "analysis": {"reviewId": "r"}}}

    result = await submit_draft(
        call, ("draft_report", {"revision": "r1"}, ("work", "report")),
        evaluation="eval.reporter", expected_head="a" * 64, context_hooks=hooks,
    )
    return calls, result


@pytest.mark.asyncio
async def test_the_backends_own_draft_is_submitted_with_the_hosts_context_and_no_claimed_result():
    hooks = Hooks()
    calls, _ = await submitted(hooks=hooks)
    pending = {"id": "eval.reporter", "revision": "not-run", "result": "pending", "failures": []}
    candidate = {
        "work": {"id": "w"}, "report": {"pages": 2}, "evaluations": [pending],
        "context": {"id": "context.1", "work": "w"},
    }
    assert calls == [
        ("draft_report", {"revision": "r1"}),
        ("prepare_review", {"candidate": candidate, "expectedHead": "a" * 64}),
    ]
    assert hooks.recorded == [{"reviewId": "r"}]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "refusal",
    [
        {"isError": True, "structuredContent": {"blocker": {"code": "stale_source"}}},
        {"structuredContent": {"success": False, "error": "stale_source"}},
    ],
)
async def test_a_refused_draft_is_not_submitted_and_the_model_gets_the_reason(refusal):
    hooks = Hooks()
    calls, result = await submitted(drafted=refusal, hooks=hooks)
    assert (result, len(calls), hooks.recorded) == (refusal, 1, [])


@pytest.mark.asyncio
async def test_blocked_work_is_not_submitted_and_its_blockers_are_named():
    blockers = [{"code": "missing_input", "message": "base failed its thresholds"}]
    blocked = {**DRAFT, "work": {"id": "w", "status": "blocked", "blockers": blockers}}
    calls, result = await submitted(drafted={"structuredContent": {"success": True, "analysis": blocked}})
    assert [name for name, _ in calls] == ["draft_report"]
    assert result["isError"] is True
    assert result["structuredContent"]["blocker"] == {"code": "work_blocked", "blockers": blockers}
    assert "missing" not in result["structuredContent"]


@pytest.mark.asyncio
async def test_incomplete_work_names_the_questions_and_documents_that_are_left_out():
    """The blockers name only the kind. In rehearsals a model then told the person that evidence was missing."""
    coverage = {"missingQuestionIds": ["costs"], "missingCitedEvidenceRefs": [], "coveredQuestionIds": ["program"]}
    blocked = {"work": {"id": "w", "status": "blocked", "blockers": []}, "report": {"coverage": coverage}}
    _, result = await submitted(drafted={"structuredContent": {"success": True, "analysis": blocked}})
    assert result["structuredContent"]["missing"] == {"missingQuestionIds": ["costs"]}
    advice = result["structuredContent"]["whatNow"]
    assert "submit all answers again" in advice
    # A model read here that the operator has to supply the quotes, and gave up.
    assert "operator" not in advice


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["missingCitedEvidenceRefs", "missingCitedInstrumentRefs"])
async def test_a_quote_that_is_missing_is_the_employees_part_whatever_a_server_calls_its_documents(name):
    coverage = {name: [{"id": "instrument.burdens", "revision": "r1"}]}
    blocked = {"work": {"id": "w", "status": "blocked", "blockers": []}, "report": {"coverage": coverage}}
    _, result = await submitted(drafted={"structuredContent": {"success": True, "analysis": blocked}})
    assert "operator" not in result["structuredContent"]["whatNow"]


@pytest.mark.asyncio
@pytest.mark.parametrize("left_out", [{}, {"missingQuestionIds": ["costs"]}])
async def test_what_only_the_operator_can_supply_is_named_to_the_person(left_out):
    coverage = {**left_out, "missingOffsetRefs": [{"id": "offset.one", "revision": "r1"}]}
    blocked = {"work": {"id": "w", "status": "blocked", "blockers": []}, "report": {"coverage": coverage}}
    _, result = await submitted(drafted={"structuredContent": {"success": True, "analysis": blocked}})
    advice = result["structuredContent"]["whatNow"]
    assert "Only the operator can supply missingOffsetRefs" in advice
    assert ("submit all answers again" in advice) is bool(left_out)


@pytest.mark.asyncio
async def test_an_unclear_draft_or_receipt_is_an_error_and_a_refused_review_leaves_no_checkpoint():
    hooks = Hooks()
    for part in ({}, {"work": {"id": "w"}}, {"work": "w", "report": {}}, None):
        with pytest.raises(MCPClientError) as refused:
            await submitted(drafted={"structuredContent": {"success": True, "analysis": part}}, hooks=hooks)
        assert refused.value.code == "schema_mismatch"
    await submitted(prepared={"isError": True}, hooks=hooks)
    with pytest.raises(MCPClientError) as refused:
        await submitted(prepared={"structuredContent": {}}, hooks=hooks)
    assert (refused.value.code, hooks.recorded) == ("invalid_review_checkpoint", [])


@pytest.mark.parametrize(
    "text", ['{"work":{},"work":{}}', '{"work":NaN}', '{"work":1e999}', "[]", "{", None, '{"work":"' + "x" * 1_000_001 + '"}']
)
def test_a_candidate_that_two_readers_could_understand_differently_is_refused(text):
    from shaleyeah_employee.review import parse_candidate

    assert parse_candidate('{"work": {"a": 1}}') == {"work": {"a": 1}}
    with pytest.raises(MCPClientError) as refused:
        parse_candidate(text)
    assert refused.value.code == "invalid_arguments"
