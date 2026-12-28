"""A conversation goes on after work is submitted, corrected and submitted again. That is the normal way of a review."""

import json

import pytest
from test_restore import seeded
from test_role_agent import role as fixture_role
from test_tool_bindings import OWNER

from shaleyeah_employee.agent import RoleRuntime, build_agent
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.review import submit_draft
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration

UNKNOWN = {
    "id": "finding.one", "basis": "unknown", "value": None, "unit": "not_applicable", "evidenceIds": [], "assumptionIds": [],
}


async def opened(root, script, accepts):
    """A role that submits work. `accepts` says for each submission whether its server takes it."""
    model, sent, hooks = ScriptedModel("openai-compatible", script), [], {}
    catalog, authority, draft = await seeded(root)

    async def submit(work_revision: str, reason: str) -> dict:
        """Submit work for review."""
        work = {
            **draft, "status": "ready_for_review", "artifact": {**draft["artifact"], "revision": work_revision},
            "findings": [{**UNKNOWN, "reason": reason}],
        }

        async def call(name, arguments):
            if name == "draft":
                return {"structuredContent": {"success": True, "analysis": {"work": work}}}
            sent.append(arguments["candidate"]["work"]["artifact"]["revision"])
            if not accepts.pop(0):
                refusal = {"success": False, "blocker": {"code": "unverified_inputs"}}
                return {"isError": True, "structuredContent": refusal}
            analysis = {"reviewId": f"review-{len(sent)}", "state": "awaiting-review", "packetDigest": "a" * 64}
            return {"structuredContent": {"success": True, "analysis": analysis}}

        parts = ("draft", {}, ("work",))
        return await submit_draft(call, parts, evaluation="eval.one", expected_head=None, context_hooks=hooks["runtime"])

    def create_agent(config=None, *, backend_config=None, **runtime):
        hooks["runtime"] = runtime["context_hooks"]
        return build_agent(config, runtime, name="reporter", instruction="Answer", tools=[submit])

    class ReporterRuntime(RoleRuntime):
        role = fixture_role()

    object.__setattr__(ReporterRuntime.role, "create_agent", create_agent)
    config = parse_reference_config(scripted_configuration(model.provider, OWNER, maxRequests=8))
    return await ReporterRuntime.open(catalog, config, **model.options()), model, sent, authority


async def ask(runtime, text):
    turn = await runtime.converse(text, subject_id="geologist.jane")
    return turn["status"], turn["code"]


def submission(revision, reason="First"):
    return ("submit", {"work_revision": revision, "reason": reason})


@pytest.mark.asyncio
async def test_a_corrected_submission_does_not_end_the_conversation(tmp_path):
    """The answers about the first draft stay, and the task takes further questions."""
    script = [submission("r2"), "Submitted.", "It waits.", submission("r3", "Corrected"), "Submitted.", "It waits."]
    runtime, model, sent, _ = await opened(tmp_path / "context", script, [True, True])
    try:
        for question in ("Submit it", "What about the first one?", "Correct it", "And now?"):
            assert await ask(runtime, question) == ("completed", None), question
        assert sent == ["r2", "r3"]
        assert "What about the first one?" in json.dumps(model.requests[-1]), "the earlier turns are still there"
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_used_revision_with_other_content_is_explained_to_the_model_and_blocks_nothing(tmp_path):
    script = [submission("r2"), submission("r2", "Corrected"), submission("r3", "Corrected"), "Submitted.", "It waits."]
    runtime, model, sent, _ = await opened(tmp_path / "context", script, [False, True])
    try:
        assert await ask(runtime, "Submit it") == ("completed", None)
        assert await ask(runtime, "And now?") == ("completed", None)
        assert sent == ["r2", "r3"], "the clash never reaches the server"
        told = json.dumps(model.requests[2])
        assert "revision_in_use" in told and "new work_revision" in told
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_an_answer_about_a_draft_still_goes_with_the_evidence_of_that_draft(tmp_path):
    runtime, _, _, authority = await opened(tmp_path / "context", [submission("r2"), "Submitted."], [True])
    try:
        assert await ask(runtime, "Submit it") == ("completed", None)
        [turn] = [row for row in runtime.catalog._rows() if row["kind"] == "turn"]
        assert json.loads(turn["sources"]), "the answer names the evidence behind the draft"
        authority.allowed = False
        assert (await ask(runtime, "And now?"))[0] == "blocked"
    finally:
        await runtime.close()
