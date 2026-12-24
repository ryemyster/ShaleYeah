"""What a role keeps of its evidence and of a review it asked for. A review is never an approval here."""

import copy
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


async def opened(root):
    worker = FixtureEmployee()

    class ReporterRuntime(RoleRuntime):
        role = role(worker)

    catalog, *_ = await seeded(root)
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
        with pytest.raises(ContextError, match="invalid_draft"):
            await runtime.review_context(work_product(runtime, status="draft"))
    finally:
        await runtime.close()


def work_product(runtime, **changes):
    records = json.loads((Path(__file__).parents[3] / "contracts/fixtures/records.json").read_text())
    work = next(item for item in records.values() if item.get("kind") == "work-product")
    return {**work, "scope": runtime.catalog.scope, **changes}
