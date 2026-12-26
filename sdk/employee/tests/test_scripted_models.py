"""Every model family answers a role's test through its real adapter, without a network."""

import json

import pytest
from employee_fixture import FixtureEmployee
from google.adk.models import LlmRequest
from google.genai import types
from test_restore import seeded
from test_role_agent import role

from shaleyeah_employee import scripted_models
from shaleyeah_employee.agent import RoleRuntime
from shaleyeah_employee.models import ConfiguredModel, ModelProviderError, parse_reference_config
from shaleyeah_employee.scripted_models import FAMILIES, ScriptedModel, scripted_configuration

OWNER = {"customerId": "operator-demo", "employeeId": "reporter"}


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", FAMILIES)
async def test_a_scripted_model_calls_a_tool_and_answers_on_every_family(tmp_path, provider):
    class ReporterRuntime(RoleRuntime):
        role = role(FixtureEmployee())

    model = ScriptedModel(provider, [("read_log", {"source": "evidence.log"}), "It starts at 0 FT."])
    config = parse_reference_config(scripted_configuration(provider, OWNER))
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await ReporterRuntime.open(catalog, config, **model.options())
    try:
        turn = await runtime.converse("check the log", subject_id="geologist.jane")
        assert (turn["status"], turn["reply"]) == ("completed", "It starts at 0 FT."), turn
        assert len(model.requests) == 2 and "read_log" in json.dumps(model.requests[1])
        assert runtime.observed()["model"]["provider"] == provider
        assert model.key not in json.dumps(model.requests)
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_an_unexpected_extra_request_fails_the_test_instead_of_repeating_an_answer(tmp_path):
    class ReporterRuntime(RoleRuntime):
        role = role(FixtureEmployee())

    model = ScriptedModel("gemini", [("read_log", {"source": "evidence.log"})])
    config = parse_reference_config(scripted_configuration("gemini", OWNER))
    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await ReporterRuntime.open(catalog, config, **model.options())
    try:
        turn = await runtime.converse("check the log", subject_id="geologist.jane")
        assert (turn["status"], turn["code"]) == ("failed", "model_unavailable")
    finally:
        await runtime.close()


CUT_OFF = {"candidates": {"finishReason": "MAX_TOKENS"}, "choices": {"finish_reason": "length"}}


@pytest.mark.parametrize("provider", FAMILIES)
@pytest.mark.asyncio
async def test_a_reply_that_was_cut_off_at_its_length_limit_is_not_shown_as_an_answer(monkeypatch, provider):
    """Half an answer reads like a whole one, for example a list of blockers without the last."""
    whole = scripted_models.model_reply

    def cut_off(family, step):
        reply = whole(family, step)
        for kind, change in CUT_OFF.items():
            if kind in reply:
                reply[kind][0] |= change
        return reply | ({"stop_reason": "max_tokens"} if "stop_reason" in reply else {})

    config = parse_reference_config(scripted_configuration(provider, OWNER))
    for text, reply, failure in (("Two blockers: the unit", cut_off, "reply_incomplete"), ("None", whole, None)):
        monkeypatch.setattr(scripted_models, "model_reply", reply)
        model = ConfiguredModel(config.agent, **ScriptedModel(provider, [text]).options())
        request = LlmRequest(
            model=model.model, contents=[types.Content(role="user", parts=[types.Part(text="What is missing?")])]
        )
        if failure is None:
            assert [answer.content.parts[0].text async for answer in model.generate_content_async(request)] == [text]
            continue
        with pytest.raises(ModelProviderError) as stopped:
            [answer async for answer in model.generate_content_async(request)]
        assert stopped.value.code == failure
