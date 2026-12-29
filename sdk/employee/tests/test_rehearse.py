"""The rehearsal command: a role's questions through its real service, several times, and what is recorded."""

import json
import sys
from types import ModuleType

import pytest
from shaleyeah_evaluations import EvaluationError
from shaleyeah_mcp import MCPClientConfig
from test_repeated_work import DEPTH, FOUND, assignment, depth_tool, started
from test_role_agent import BEARER

from shaleyeah_employee import rehearse as command
from shaleyeah_employee.context import private_file
from shaleyeah_employee.rehearse import load_questions, main
from shaleyeah_employee.service.rehearsal import Rehearsal

QUESTIONS = {
    "version": "0.1.0",
    "questions": [
        {"id": "depth", "ask": "How deep is it?", "requires": {"calls": [["read_depth"]]}},
        {"id": "again", "ask": "And in total?", "keptApart": True},
    ],
}


@pytest.fixture
def rehearsal(tmp_path, monkeypatch):
    """A role as an operator has it: its module, its private files and its settings in the environment."""
    root = tmp_path / "private"
    root.mkdir(mode=0o700)
    tool, _ = depth_tool([FOUND])
    script = [DEPTH, "It is 10000 ft.", "That is 9999 ft."] * 2
    ready = Rehearsal(root, assignment())
    runtime, config, options, model = started(ready, script, tool, build_only=True)
    module = ModuleType("fixture_role")
    module.Runtime = runtime
    monkeypatch.setitem(sys.modules, "fixture_role", module)

    async def token():
        return BEARER

    backend = MCPClientConfig(endpoint="https://fixture.invalid/mcp", credential=token)
    monkeypatch.setattr(command, "host_options", lambda role, config: {**options, "backend_config": backend})
    monkeypatch.setattr(command, "parse_reference_config", lambda value: config)
    private_file(root, "models.json").write_text("{}")
    monkeypatch.setenv("FIXTURE_SERVICE_CONFIG_FILE", ready.save())
    monkeypatch.setenv("FIXTURE_MODEL_CONFIG_FILE", str(root / "models.json"))
    questions = tmp_path / "questions.json"
    questions.write_text(json.dumps(QUESTIONS))
    return questions, root / "recordings.json", model


def test_each_run_is_a_conversation_of_its_own_and_records_the_bare_answer_with_what_was_seen(rehearsal, capsys):
    questions, output, model = rehearsal
    assert main(["fixture_role", str(questions), "--runs", "2", "--output", str(output)]) == 0
    document = json.loads(output.read_text())
    assert (document["kind"], document["role"], document["runs"]) == ("answer-recordings", "reporter", 2)
    assert document["qualification"] == "none"
    assert document["model"]["id"] == "scripted-model-001" and output.stat().st_mode & 0o077 == 0
    records = document["recordings"]
    assert [(item["questionId"], item["run"], item["keptApart"]) for item in records] == [
        ("depth", 1, False), ("again", 1, True), ("depth", 2, False), ("again", 2, True),
    ]
    first, second = records[:2]
    assert first["results"] == [{"tool": "read_depth", "arguments": {"well": "A"}, "result": FOUND}]
    assert [step["tool"] for step in first["steps"]] == [None, "read_depth", None] and first["steps"][1]["bytes"] > 0
    assert second["answer"] == "That is 9999 ft.", "without the note, so that it can be graded"
    assert "9999" not in json.dumps(model.requests[3]), "the second run knows nothing of the first"
    summary = json.loads(capsys.readouterr().out)
    assert summary["depth"] == {"asked": 2, "right": 2, "problems": {}}
    assert summary["again"] == {"asked": 2, "right": 0, "problems": {"unsupported-number: 9999": 2}}


def test_a_recording_is_never_written_over_and_wrong_settings_start_nothing(rehearsal, monkeypatch, capsys):
    questions, output, model = rehearsal
    output.write_text("earlier")
    call = ["fixture_role", str(questions), "--output", str(output)]
    assert main(call) == 2 and output.read_text() == "earlier"
    output.unlink()
    assert main([*call, "--runs", "0"]) == 2
    assert main(["json", *call[1:]]) == 2 and main(["no_such_module", *call[1:]]) == 2
    monkeypatch.delenv("FIXTURE_MODEL_CONFIG_FILE")
    assert main(call) == 2
    assert model.requests == [] and "invalid_rehearsal" in capsys.readouterr().err


@pytest.mark.parametrize(
    "questions",
    [[], [{"id": "a", "ask": " "}], [{"id": "a", "ask": "x"}] * 2, [{"id": "a", "ask": "x", "answer": "y"}],
     [{"id": "a", "ask": "x", "requires": {"calls": ["tool"]}}], [{"id": "a", "ask": "x", "keptApart": "yes"}]],
)
def test_questions_in_another_form_are_refused(tmp_path, questions):
    file = tmp_path / "questions.json"
    file.write_text(json.dumps({"version": "0.1.0", "questions": questions}))
    with pytest.raises(EvaluationError, match="invalid_questions"):
        load_questions(file)
