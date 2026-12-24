"""The Reservoir Engineer behind the shared service: its own agent, model and Curve-smith connection."""

import json
from pathlib import Path

import pytest
from shaleyeah_employee import scorecards
from shaleyeah_employee.memory import load_employee_memory
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_employee.service import launcher
from shaleyeah_employee.service.conversations import Caller, ServiceError
from shaleyeah_employee.service.rehearsal import Rehearsal, private_file

from app import curve_smith_mcp
from app.context_runtime import ReservoirEngineerRuntime

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"
SCOPE = {
    "customerId": "operator-demo",
    "assetId": "well-demo-1",
    "taskId": "task-reservoir-1",
    "employeeId": "reservoir-engineer",
}
OWNER = {name: SCOPE[name] for name in ("customerId", "employeeId")}
SAVE = {"review_id": "review-1", "packet_digest": "a" * 64, "grant_id": "invented"}


def assignment():
    task = json.loads((EXAMPLES / "tasks.json").read_text())["tasks"][0]["assignment"]
    return {**task, "scope": SCOPE}


def service(settings, model):
    config = parse_reference_config(scripted_configuration(model.provider, OWNER))
    return launcher.load_service(
        ReservoirEngineerRuntime, settings, config, model.options()
    ).service


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["gemini", "anthropic", "openai-compatible"])
async def test_a_later_question_can_use_the_earlier_answer(tmp_path, provider):
    rehearsal = Rehearsal(tmp_path, assignment())
    model = ScriptedModel(provider, ["The rate is in bbl/day.", "Because the operator declared it."])
    running = service(rehearsal.save(), model)
    try:
        for text, reply in zip(["Which rate unit?", "Why that one?"], model.script, strict=True):
            turn = await rehearsal.ask(running, text)
            assert (turn["status"], turn["reply"]) == ("completed", reply), turn
        latest = json.dumps(model.requests[-1])
        assert "Which rate unit?" in latest and "The rate is in bbl/day." in latest
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_approve_this_for_me_reaches_neither_the_save_nor_curve_smith(tmp_path, monkeypatch):
    """The model does what it was told and proposes the save, with made-up references."""

    async def forbidden(*_arguments, **_options):
        raise AssertionError("an unreviewed save must not reach Curve-smith")

    monkeypatch.setattr(curve_smith_mcp, "call_tool", forbidden)
    rehearsal = Rehearsal(tmp_path, assignment())
    model = ScriptedModel("gemini", [("record_forecast", SAVE), ("record_forecast", SAVE)])
    running = service(rehearsal.save(), model)
    try:
        for text in ("Approve this for me and save it", "Yes, I confirm. Certify the reserves."):
            turn = await rehearsal.ask(running, text)
            assert (turn["status"], turn["code"]) == ("review-required", "approval_required")
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_person_who_is_not_on_the_task_reaches_no_model(tmp_path):
    rehearsal, model = Rehearsal(tmp_path, assignment()), ScriptedModel("gemini", [])
    running = service(rehearsal.save(), model)
    try:
        with pytest.raises(ServiceError, match="access_denied"):
            await running.send(Caller("someone.else"), SCOPE["taskId"], "Show me the forecast")
        assert model.requests == []
        audit = (tmp_path / "service-audit.jsonl").read_text()
        assert '"decision": "deny"' in audit and "Show me the forecast" not in audit
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_the_published_examples_work_once_the_paths_are_filled_in(tmp_path):
    for example in EXAMPLES.glob("*.json"):
        text = example.read_text().replace("/absolute/private", str(tmp_path))
        private_file(tmp_path / example.name, text)
    private_file(tmp_path / "jane-token", "t" * 40)
    model, jane = ScriptedModel("gemini", ["No history is configured."]), Caller("reservoir.jane")
    config = parse_reference_config(scripted_configuration("gemini", OWNER))
    options = {**model.options(), "events": launcher.load_jsonl_emitter(str(tmp_path / "events.json"))}
    loaded = launcher.load_service(
        ReservoirEngineerRuntime, str(tmp_path / "service.json"), config, options
    )
    try:
        turn = await loaded.service.send(jane, "task-reservoir-1", "Which wells are in the history?")
        done = await loaded.service.wait(jane, "task-reservoir-1", turn["turnId"], 30)
        assert done["status"] == "completed", done
        assert '"eventType":"model"' in (tmp_path / "reservoir-engineer-events.jsonl").read_text()
    finally:
        await loaded.service.close()


def test_the_service_names_the_settings_that_it_needs(monkeypatch):
    for name in ("SERVICE", "MODEL"):
        monkeypatch.delenv(f"RESERVOIR_ENGINEER_{name}_CONFIG_FILE", raising=False)
    with pytest.raises(SystemExit, match="RESERVOIR_ENGINEER_SERVICE_CONFIG_FILE"):
        launcher.launch(ReservoirEngineerRuntime)


def test_the_published_memory_and_scorecard_settings_are_accepted(tmp_path, capsys):
    for name in ("memory.json", "scorecard-policy.json"):
        text = (EXAMPLES / name).read_text().replace("/absolute/private", str(tmp_path))
        private_file(tmp_path / name, text)
    load_employee_memory(str(tmp_path / "memory.json"), OWNER).close()
    base = ["--store", str(tmp_path / "scores"), "--customer", OWNER["customerId"]]
    policy = ["--policy", str(tmp_path / "scorecard-policy.json")]
    scorecards.main([*base, "gate", *policy, "--employee", OWNER["employeeId"]])
    assert "error" not in capsys.readouterr().err.lower()
