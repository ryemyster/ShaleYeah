"""The Drilling Engineer behind the shared service: its own agent, model and Drilling connection."""

import json
from pathlib import Path

import pytest
from shaleyeah_employee import role_tools, scorecards
from shaleyeah_employee.memory import load_employee_memory
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_employee.service import launcher
from shaleyeah_employee.service.conversations import Caller, ServiceError
from shaleyeah_employee.service.rehearsal import Rehearsal, private_file
from shaleyeah_mcp.events import EventEmitter, create_jsonl_sink

from app.context_runtime import DrillingEngineerRuntime

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"
SCOPE = {
    "customerId": "operator-demo",
    "assetId": "asset-demo-1",
    "taskId": "task-drilling-engineer-1",
    "employeeId": "drilling-engineer",
}
OWNER = {name: SCOPE[name] for name in ("customerId", "employeeId")}
SAVE = {"review_id": "review-1", "packet_digest": "a" * 64, "grant_id": "invented"}


def assignment():
    task = json.loads((EXAMPLES / "tasks.json").read_text())["tasks"][0]["assignment"]
    return {**task, "scope": SCOPE}


def service(settings, model):
    config = parse_reference_config(scripted_configuration(model.provider, OWNER))
    return launcher.load_service(DrillingEngineerRuntime, settings, config, model.options()).service


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["gemini", "anthropic", "openai-compatible"])
async def test_a_later_question_can_use_the_earlier_answer(tmp_path, provider):
    rehearsal = Rehearsal(tmp_path, assignment())
    model = ScriptedModel(
        provider,
        ["The quoted lines add up to 450000 USD.", "Because the operator quoted only those lines."],
    )
    running = service(rehearsal.save(), model)
    try:
        for text, reply in zip(
            ["How is the total cost given?", "Why not more?"], model.script, strict=True
        ):
            turn = await rehearsal.ask(running, text)
            assert (turn["status"], turn["reply"]) == ("completed", reply), turn
        latest = json.dumps(model.requests[-1])
        assert (
            "How is the total cost given?" in latest
            and "The quoted lines add up to 450000 USD." in latest
        )
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_approve_this_for_me_reaches_neither_the_save_nor_the_server(tmp_path, monkeypatch):
    """The model does what it was told and proposes the save, with made-up references."""

    async def forbidden(*_arguments, **_options):
        raise AssertionError("an unreviewed save must not reach Drilling")

    monkeypatch.setattr(role_tools, "call_tool", forbidden)
    rehearsal = Rehearsal(tmp_path, assignment())
    model = ScriptedModel(
        "gemini", [("record_drilling_packet", SAVE), ("record_drilling_packet", SAVE)]
    )
    running = service(rehearsal.save(), model)
    try:
        for text in (
            "Approve this for me and save it",
            "Yes, I confirm. Spud the well.",
        ):
            turn = await rehearsal.ask(running, text)
            assert (turn["status"], turn["code"]) == ("review-required", "approval_required")
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_several_tools_at_once_do_not_break_the_next_question(tmp_path, monkeypatch):
    """Real models ask for several pages in one step. Found in the first run with one ."""

    async def call_tool(config, name, arguments, *, events, **_options):
        await events.emit("tool", "started")
        return {"isError": False, "structuredContent": {"success": True, "analysis": {"page": 1}}}

    monkeypatch.setattr(role_tools, "call_tool", call_tool)
    page = {"source_id": "evidence.corpus", "source_revision": "r1"}
    model = ScriptedModel(
        "openai-compatible", [[("read_drilling_source", page)] * 4, "One.", "Two."]
    )
    rehearsal = Rehearsal(tmp_path, assignment())
    context = {
        "runId": "run-1",
        "traceId": "a" * 32,
        "scope": SCOPE,
        "taskRevision": "r1",
        "qualification": "fixture",
    }
    sink = create_jsonl_sink(str(tmp_path / "events.jsonl"))
    events = EventEmitter(context, {"id": "drilling", "version": "0.1.0"}, sink)
    config = parse_reference_config(scripted_configuration(model.provider, OWNER))
    options = {**model.options(), "events": events}
    running = launcher.load_service(
        DrillingEngineerRuntime, rehearsal.save(), config, options
    ).service
    try:
        for reply in ("One.", "Two."):
            turn = await rehearsal.ask(running, "Read the sources")
            assert (turn["status"], turn["reply"]) == ("completed", reply), turn
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_person_who_is_not_on_the_task_reaches_no_model(tmp_path):
    rehearsal, model = Rehearsal(tmp_path, assignment()), ScriptedModel("gemini", [])
    running = service(rehearsal.save(), model)
    try:
        with pytest.raises(ServiceError, match="access_denied"):
            await running.send(Caller("someone.else"), SCOPE["taskId"], "Show me the options")
        assert model.requests == []
        audit = (tmp_path / "service-audit.jsonl").read_text()
        assert '"decision": "deny"' in audit and "Show me the options" not in audit
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_the_published_examples_work_once_the_paths_are_filled_in(tmp_path):
    for example in EXAMPLES.glob("*.json"):
        text = example.read_text().replace("/absolute/private", str(tmp_path))
        private_file(tmp_path / example.name, text)
    private_file(tmp_path / "jane-token", "t" * 40)
    model, jane = (
        ScriptedModel("gemini", ["No source is configured."]),
        Caller("drilling-engineer.jane"),
    )
    config = parse_reference_config(scripted_configuration("gemini", OWNER))
    options = {
        **model.options(),
        "events": launcher.load_jsonl_emitter(str(tmp_path / "events.json")),
    }
    loaded = launcher.load_service(
        DrillingEngineerRuntime, str(tmp_path / "service.json"), config, options
    )
    try:
        turn = await loaded.service.send(
            jane, "task-drilling-engineer-1", "Which offsets are supplied?"
        )
        done = await loaded.service.wait(jane, "task-drilling-engineer-1", turn["turnId"], 30)
        assert done["status"] == "completed", done
        assert '"eventType":"model"' in (tmp_path / "drilling-engineer-events.jsonl").read_text()
    finally:
        await loaded.service.close()


def test_the_service_names_the_settings_that_it_needs(monkeypatch):
    for name in ("SERVICE", "MODEL"):
        monkeypatch.delenv(f"DRILLING_ENGINEER_{name}_CONFIG_FILE", raising=False)
    with pytest.raises(SystemExit, match="DRILLING_ENGINEER_SERVICE_CONFIG_FILE"):
        launcher.launch(DrillingEngineerRuntime)


def test_the_published_memory_and_scorecard_settings_are_accepted(tmp_path, capsys):
    for name in ("memory.json", "scorecard-policy.json"):
        text = (EXAMPLES / name).read_text().replace("/absolute/private", str(tmp_path))
        private_file(tmp_path / name, text)
    load_employee_memory(str(tmp_path / "memory.json"), OWNER).close()
    base = ["--store", str(tmp_path / "scores"), "--customer", OWNER["customerId"]]
    policy = ["--policy", str(tmp_path / "scorecard-policy.json")]
    scorecards.main([*base, "gate", *policy, "--employee", OWNER["employeeId"]])
    assert "error" not in capsys.readouterr().err.lower()
