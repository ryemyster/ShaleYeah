"""Generic employee hooks report source-bound drafts without claiming approval."""

import copy
from types import SimpleNamespace

import pytest
from shaleyeah_contracts.events import EventValidationError
from shaleyeah_mcp.events import EventEmitter
from test_restore import SOURCE, seeded

from shaleyeah_employee.events import EmployeeEvents


def observed_reporter(scope, revision):
    """The reporter's event recorder, and the list that it writes to."""
    observed = []

    async def sink(record):
        observed.append(copy.deepcopy(record))

    context = {
        "runId": "run.reporter",
        "traceId": "1234567890abcdef1234567890abcdef",
        "scope": scope,
        "taskRevision": revision,
        "qualification": "fixture",
    }
    emitter = EventEmitter(context, {"id": "reporter-adk", "version": "0.1.0"}, sink)
    return EmployeeEvents(emitter), observed


@pytest.mark.asyncio
async def test_reporter_events_use_its_scope_and_preserve_zero_without_raw_output(tmp_path):
    catalog, authority, work = await seeded(tmp_path / "context")
    observer, observed = observed_reporter(authority.scope, work["taskRevision"])
    try:
        await observer.record_work(work)
        assert len(observed) == 1 and observed[0]["context"]["scope"]["employeeId"] == "reporter"
        assert observed[0]["modelConfidence"] == 0
        assert observed[0]["status"] == "review-required"
        assert "Fixture draft awaits review" not in str(observed)
        forged = copy.deepcopy(work)
        forged["scope"]["employeeId"] = "other"
        with pytest.raises(EventValidationError):
            await observer.record_work(forged)
        assert len(observed) == 1
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_the_record_names_every_source_that_a_result_rests_on():
    first, second = copy.deepcopy(SOURCE), copy.deepcopy(SOURCE)
    second["evidence"]["id"] = second["artifact"]["id"] = "evidence.second"
    observer, observed = observed_reporter(first["scope"], first["taskRevision"])
    tool = SimpleNamespace(name="compare")
    call = SimpleNamespace(actions=SimpleNamespace(requested_tool_confirmations={}))

    async def returned(analysis):
        await observer.after_tool(tool, {}, call, {"structuredContent": {"analysis": analysis}})

    await returned({"sourceArtifacts": [first, second]})
    await returned({"sourceArtifact": first})
    await returned({"note": "rests on no source"})
    named = [[reference["id"] for reference in record["refs"]] for record in observed]
    assert named == [[first["evidence"]["id"], "evidence.second"], [first["evidence"]["id"]]]
    foreign = {**second, "scope": {**second["scope"], "customerId": "someone-else"}}
    for bad in ([first, foreign], "evidence"):
        with pytest.raises(EventValidationError):
            await returned({"sourceArtifacts": bad})
    assert len(observed) == 2, "one wrong source stops the whole record"
