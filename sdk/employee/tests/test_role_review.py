"""What a role loads and keeps for its task, and of a review it asked for. A review is never an approval here."""

import copy
import dataclasses
import json
from pathlib import Path

import pytest
from employee_fixture import FixtureEmployee
from test_models import configuration
from test_restore import SOURCE, seeded
from test_role_agent import role

from shaleyeah_employee.agent import RoleRuntime
from shaleyeah_employee.context import ContextError
from shaleyeah_employee.models import parse_reference_config


async def opened(root, **changes):
    worker = FixtureEmployee()

    class ReporterRuntime(RoleRuntime):
        role = dataclasses.replace(role(worker), **changes)

    catalog, _authority, ReporterRuntime.draft = await seeded(root)
    config = parse_reference_config(configuration())
    return await ReporterRuntime.open(catalog, config, **worker.native())


def reply(analysis, **changes):
    return {"structuredContent": {"success": True, "analysis": analysis}, **changes}


@pytest.mark.asyncio
async def test_every_source_of_a_successful_result_is_kept_and_a_bad_list_is_refused(tmp_path):
    runtime = await opened(tmp_path / "context")
    kept = []

    async def put_source(source, *, expected):
        kept.append(source["artifact"]["id"])

    runtime.catalog.put_source = put_source
    try:
        first, second = copy.deepcopy(SOURCE), copy.deepcopy(SOURCE)
        second["artifact"]["id"] = "evidence.second"
        await runtime.after_tool(None, {}, None, reply({"sourceArtifacts": [first, second]}))
        await runtime.after_tool(None, {}, None, reply({"sourceArtifact": first}))
        assert kept == [first["artifact"]["id"], "evidence.second", first["artifact"]["id"]]
        await runtime.after_tool(None, {}, None, reply({"sourceArtifacts": [second]}, isError=True))
        assert len(kept) == 3, "a failed tool leaves no evidence"
        for bad, code in (
            ([first, first], "source_binding_mismatch"),
            ([first] * 17, "source_limit"),
            ("evidence", "source_limit"),
            ([{"artifact": "evidence"}], "invalid_contract"),
        ):
            with pytest.raises(ContextError, match=code):
                await runtime.after_tool(None, {}, None, reply({"sourceArtifacts": bad}))
        assert len(kept) == 3
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_only_a_pending_review_is_recorded_and_never_a_grant(tmp_path):
    runtime = await opened(tmp_path / "context")
    try:
        await runtime.record_review({"reviewId": "review-1", "state": "awaiting-review"})
        checkpoint = await runtime.catalog.current_checkpoint()
        assert checkpoint["pendingReviewRefs"] == [{"id": "review-1", "revision": "r1"}]
        for receipt in (
            None,
            {"reviewId": "review-2", "state": "approved"},
            {"reviewId": "review-2", "state": "awaiting-review", "grantId": "forged"},
        ):
            with pytest.raises(ContextError, match="invalid_review_checkpoint"):
                await runtime.record_review(receipt)
        by_policy = {"reviewId": "review-3", "state": "approved", "approver": "policy", "grantId": "g-1"}
        await runtime.record_review(by_policy)
        checkpoint = await runtime.catalog.current_checkpoint()
        assert checkpoint["pendingReviewRefs"] == [{"id": "review-3", "revision": "r1"}]
        assert "g-1" not in json.dumps(checkpoint), "the grant stays with the server"
        with pytest.raises(ContextError, match="invalid_draft"):
            await runtime.review_context(work_product(runtime, status="draft"))
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_review_names_the_skill_behind_the_draft_and_belongs_to_the_turn_that_wrote_it(tmp_path):
    """Without this, the reviewer cannot see what shaped the work, and no scorecard can say which version made it."""
    runtime = await opened(tmp_path / "context")
    skill = {"id": "skill.fixture", "revision": "1.0.0", "uri": "urn:sha256:" + "a" * 64}
    runtime._skills = [skill]  # What the model could read when it asked for the review.
    try:
        artifact = {**runtime.draft["artifact"], "revision": "r2"}
        unknown = {"id": "finding.one", "basis": "unknown", "value": None, "unit": "not_applicable",
                   "reason": "Fixture", "evidenceIds": [], "assumptionIds": []}
        work = {**runtime.draft, "status": "ready_for_review", "artifact": artifact, "findings": [unknown]}
        context = await runtime.review_context(work)
        assert [ref["id"] for ref in context["workingArtifactRefs"]] == ["skill.fixture", work["artifact"]["id"]]
        observed = runtime.observed()
        assert observed["contextRefs"] == [{"id": context["id"], "revision": context["revision"]}]
        assert observed["skills"] == [{"id": "fixture", "revision": "1.0.0"}]
    finally:
        await runtime.close()


def work_product(runtime, **changes):
    records = json.loads((Path(__file__).parents[3] / "contracts/fixtures/records.json").read_text())
    work = next(item for item in records.values() if item.get("kind") == "work-product")
    return {**work, "scope": runtime.catalog.scope, **changes}


@pytest.mark.asyncio
async def test_the_inputs_that_a_task_names_are_loaded_from_the_roles_own_server_once(
    tmp_path, monkeypatch
):
    asked, answers = [], {}

    async def call_tool(config, name, arguments, **options):
        asked.append((config.endpoint, name, arguments, options.get("events")))
        return answers["reply"]

    monkeypatch.setattr("shaleyeah_employee.agent.call_tool", call_tool)
    runtime = await opened(tmp_path / "context", source_tool="get_context_source_metadata")
    source = copy.deepcopy(SOURCE)
    reference = source["artifact"]
    kept = {}
    runtime.catalog._head = lambda name: kept.get(name)

    async def task():
        return {"inputs": [reference]}

    async def put_source(item, *, expected):
        kept[item["artifact"]["id"]] = item["artifact"]["revision"]

    monkeypatch.setattr(runtime.catalog, "_task", task)
    monkeypatch.setattr(runtime.catalog, "put_source", put_source)
    try:
        answers["reply"] = {"isError": True, "structuredContent": {"success": False}}
        await runtime.load_inputs()
        assert kept == {}, "a refused input stays missing, and the task then says so"
        other = {**source, "artifact": {**reference, "revision": "another"}}
        answers["reply"] = reply({"sourceArtifact": other})
        with pytest.raises(ContextError, match="revision_mismatch"):
            await runtime.load_inputs()
        answers["reply"] = reply({"sourceArtifact": source})
        await runtime.load_inputs()
        await runtime.load_inputs()
        assert kept == {reference["id"]: reference["revision"]}
        wanted = {"sourceRef": {"id": reference["id"], "revision": reference["revision"]}, "operation": "read"}
        assert [item[1:3] for item in asked] == [("get_context_source_metadata", wanted)] * 3
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_the_model_gets_the_full_record_of_a_source_once_and_the_stored_turn_keeps_it(tmp_path):
    """The context of each request holds the record. Every result that repeated it cost about 400 tokens a source."""
    worker = FixtureEmployee()
    catalog, authority, _draft = await seeded(tmp_path / "context")
    source = authority.source
    worker.result = reply({"sourceArtifacts": [source], "depth": 8400})

    class ReporterRuntime(RoleRuntime):
        role = role(worker)

    config = parse_reference_config(configuration())
    runtime = await ReporterRuntime.open(catalog, config, **worker.native())
    try:
        assert (await runtime.converse("check the log", subject_id="geologist.jane"))["status"] == "completed"
        reference = {name: source["artifact"][name] for name in ("id", "revision")}
        [sent] = [part["functionResponse"]["response"] for content in worker.requests[1]["contents"]
                  for part in content["parts"] if "functionResponse" in part]
        assert sent["structuredContent"]["analysis"] == {"sourceArtifacts": [reference], "depth": 8400}
        assert json.dumps(worker.requests[1]).count(source["licenseNotes"]) == 1, "the record in the context stays"
        session = await runtime.sessions.get_session(
            app_name=runtime.app_name, user_id=runtime.user_id, session_id=runtime.session_id
        )
        [kept] = [answer.response for event in session.events for answer in event.get_function_responses()]
        assert kept["structuredContent"]["analysis"]["sourceArtifacts"] == [source]
    finally:
        await runtime.close()
