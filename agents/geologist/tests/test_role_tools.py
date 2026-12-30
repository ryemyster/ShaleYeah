"""What each tool of the Geologist sends to Geowiz, and what the model gets back."""

import inspect
import json

import pytest
from shaleyeah_employee import role_tools
from shaleyeah_mcp import MCPClientConfig, MCPClientError

from app import geowiz_mcp

FINDING = {
    "finding_type": "formation",
    "title": "The log reaches 8410 ft",
    "summary": "Depth and curves were measured. No formation top is established.",
    "confidence": 0.1,
    "data_source": "evidence.log-1",
    "assumptions": ["The header names the right well"],
    "uncertainty": "Nobody has compared the log with core.",
}
WORDS = {
    "findingType": "formation",
    "title": "The log reaches 8410 ft",
    "summary": "Depth and curves were measured. No formation top is established.",
    "confidence": 0.1,
    "dataSource": "evidence.log-1",
    "assumptions": ["The header names the right well"],
    "uncertainty": "Nobody has compared the log with core.",
}
TASK = {"taskRef": {"id": "task.geology", "revision": "r1"}}
PROFILE = {"provider": "gemini", "model": "fixture-001"}


async def credential():
    raise AssertionError("Mocked role mapping must not resolve credentials")


BACKEND = MCPClientConfig(endpoint="https://operator.example/mcp", credential=credential)


@pytest.fixture
def calls(monkeypatch):
    """Every call to Geowiz, which answers each one with success."""
    made = []

    async def client(config, name, arguments, **_options):
        made.append((name, arguments))
        analysis = PROFILE if name == "get_model_profile" else {"observed": True}
        payload = {"success": True, "analysis": analysis}
        text = [{"type": "text", "text": json.dumps(payload)}]
        return {"isError": False, "structuredContent": payload, "content": text}

    monkeypatch.setattr(role_tools, "call_tool", client)
    return made


@pytest.mark.asyncio
async def test_role_tools_send_only_what_was_asked_and_return_each_result_once(calls):
    tools = geowiz_mcp.GeologistTools(BACKEND, expected_profile=PROFILE)
    result = await tools.assess_geowiz_quality("approved.las")
    assert result == {"isError": False, "structuredContent": {"success": True, "analysis": {"observed": True}}}, (
        "the same packet a second time, as text"
    )
    await tools.assess_geowiz_quality("approved.las", 0.9)
    await tools.analyze_geowiz_formation("approved.las", ["Wolfcamp"])
    await tools.process_geowiz_well_logs("approved.las", cursor="page-2", page_size=10)
    await tools.review_geowiz_dataset("approved.gpkg", layer="wells")
    await tools.draft_geowiz_finding("task.geology", "r1", FINDING, "r3")
    await tools.get_geowiz_review_status("review.1")
    await tools.get_geowiz_review_status()
    await tools.save_geowiz_finding("review.1", "b" * 64, "grant.1")
    assert calls == [
        ("assess_quality", {"filePath": "approved.las"}),
        ("assess_quality", {"filePath": "approved.las", "thresholds": {"completeness": 0.9}}),
        ("get_model_profile", {}),
        ("analyze_formation", {"filePath": "approved.las", "formations": ["Wolfcamp"]}),
        ("process_well_logs", {"filePath": "approved.las", "cursor": "page-2", "pageSize": 10}),
        ("review_dataset", {"filePath": "approved.gpkg", "layer": "wells"}),
        ("draft_finding", {**TASK, "finding": WORDS, "revision": "r3"}),
        ("get_review_status", {"reviewId": "review.1"}),
        ("get_review_status", {}),
        ("save_finding", {"reviewId": "review.1", "packetDigest": "b" * 64, "grantId": "grant.1"}),
    ]


def test_every_tool_that_reads_a_source_says_how_to_name_it():
    """In a rehearsal, a model gave the source's address, was refused and did not try again."""
    tools = [tool for name, tool in vars(geowiz_mcp.GeologistTools).items() if inspect.isfunction(tool)]
    reading = [tool for tool in tools if "file_path" in inspect.signature(tool).parameters]
    assert len(reading) == 4
    for tool in reading:
        assert "file_path: The `id` of a source of the task" in inspect.getdoc(tool), tool.__name__


@pytest.mark.asyncio
async def test_a_refusal_keeps_its_reason(monkeypatch):
    refusal = {
        "isError": True,
        "structuredContent": {"success": False, "blocker": {"code": "stale_evidence"}},
        "content": [{"type": "text", "text": "stale_evidence"}],
    }

    async def client(*_args, **_options):
        return refusal

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = geowiz_mcp.GeologistTools(BACKEND)
    assert await tools.review_geowiz_dataset("old.gpkg") == refusal
    # A refused draft is the answer. Nothing is submitted in its place.
    assert await tools.prepare_geowiz_review("task.geology", "r1", FINDING) == refusal


@pytest.mark.asyncio
async def test_geowiz_own_draft_is_submitted_and_not_a_copy_of_the_models(monkeypatch):
    work = {"artifact": {"id": "work.geology", "revision": "r2"}, "status": "ready_for_review"}
    drafted = {"work": work, "finding": WORDS, "sourceArtifacts": []}
    manifest = {"kind": "context-manifest"}
    receipt = {"reviewId": "review.1", "state": "awaiting-review"}
    recorded, made = [], []

    class Hooks:
        async def review_context(self, actual):
            assert actual == work
            return manifest

        async def record_review(self, actual):
            recorded.append(actual)

    async def client(config, name, arguments, **_options):
        made.append((name, arguments))
        analysis = drafted if name == "draft_finding" else receipt
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", client)
    tools = geowiz_mcp.GeologistTools(BACKEND, context_hooks=Hooks())
    await tools.prepare_geowiz_review("task.geology", "r1", FINDING, "r2", "a" * 64)
    (first, asked), (second, submitted) = made
    assert (first, second) == ("draft_finding", "prepare_review")
    assert asked == {**TASK, "finding": WORDS, "revision": "r2"}
    pending = {"id": "eval.geologist", "revision": "not-run", "result": "pending", "failures": []}
    assert submitted == {
        "candidate": {"work": work, "finding": WORDS, "context": manifest, "evaluations": [pending]},
        "expectedHead": "a" * 64,
    }
    assert recorded == [receipt]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    [
        {"finding_type": "document"},
        {"confidence": 3},
        {"uncertainty": None},
        {"work": {"findings": []}},
        {"evaluations": [{"result": "passed"}]},
    ],
)
async def test_a_finding_that_does_not_fit_is_explained_before_geowiz_is_asked(calls, change):
    tools = geowiz_mcp.GeologistTools(BACKEND)
    for tool in (tools.draft_geowiz_finding, tools.prepare_geowiz_review):
        answer = (await tool("task.geology", "r1", {**FINDING, **change}))["structuredContent"]
        assert answer["success"] is False and answer["blocker"] == {"code": "invalid_arguments"}
        assert next(iter(change)) in answer["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_a_client_failure_is_never_turned_into_an_answer(monkeypatch):
    async def client(*_args, **_options):
        raise MCPClientError("forbidden", "user_action")

    monkeypatch.setattr(role_tools, "call_tool", client)
    with pytest.raises(MCPClientError) as error:
        await geowiz_mcp.GeologistTools(BACKEND).assess_geowiz_quality("fixture.las")
    assert error.value.code == "forbidden"


@pytest.mark.asyncio
async def test_declared_assumptions_are_forwarded_and_wrong_ones_stop_before_geowiz(calls):
    tools = geowiz_mcp.GeologistTools(BACKEND, expected_profile=PROFILE)
    density = {"matrixDensity": 2.65, "fluidDensity": 1, "unit": "g/cm3", "basis": "operator scenario"}
    confidence = {"value": 0, "basis": "unqualified reviewer assessment"}
    await tools.analyze_geowiz_formation(
        "approved.las",
        density_assumptions_json=json.dumps(density),
        review_confidence_json=json.dumps(confidence),
    )
    assert calls[-1][1]["densityAssumptions"] == density
    assert calls[-1][1]["reviewConfidence"] == confidence
    calls.clear()
    # Before #1176 this ended the turn, and the person got no answer.
    for text in ('{"matrixDensity":2.65}', "not-json", "[]", '{"matrixDensity":NaN}', "x" * 3000):
        refusal = await tools.analyze_geowiz_formation("approved.las", density_assumptions_json=text)
        answer = refusal["structuredContent"]
        assert refusal["isError"] and answer["blocker"] == {"code": "invalid_arguments"}, text
        assert "matrixDensity, fluidDensity, unit" in answer["error"] and "Leave it out" in answer["error"]
        assert text not in answer["error"]
    refusal = await tools.analyze_geowiz_formation("approved.las", review_confidence_json='{"value": 7, "basis": "x"}')
    assert "review_confidence_json" in refusal["structuredContent"]["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_another_model_profile_on_the_server_stops_the_analysis(calls):
    for expected, asked in ((None, []), ({"provider": "anthropic"}, ["get_model_profile"])):
        calls.clear()
        with pytest.raises(MCPClientError):
            await geowiz_mcp.GeologistTools(BACKEND, expected_profile=expected).analyze_geowiz_formation("a.las")
        assert [name for name, _ in calls] == asked


@pytest.mark.asyncio
async def test_a_finding_that_a_model_wrote_as_text_is_read_with_the_same_checks(calls):
    """A small model did this in a rehearsal. Its finding is read, and a field that Geowiz does not know is refused."""
    tools = geowiz_mcp.GeologistTools(BACKEND, expected_profile=PROFILE)
    await tools.draft_geowiz_finding("task.geology", "r1", json.dumps(FINDING))
    assert calls == [("draft_finding", {**TASK, "finding": WORDS, "revision": "r1"})]
    refusal = await tools.draft_geowiz_finding("task.geology", "r1", json.dumps({**FINDING, "approved": True}))
    assert refusal["isError"] and len(calls) == 1
