import pytest
from shaleyeah_mcp import MCPClientConfig, MCPClientError

from shaleyeah_employee.review import EmployeeReviewSupervisor, person_confirms_unless_policy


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
