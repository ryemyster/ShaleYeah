"""Every model family answers a role's test through its real adapter, without a network."""

import json

import pytest
from employee_fixture import FixtureEmployee
from test_restore import seeded
from test_role_agent import role

from shaleyeah_employee.agent import RoleRuntime
from shaleyeah_employee.models import parse_reference_config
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
