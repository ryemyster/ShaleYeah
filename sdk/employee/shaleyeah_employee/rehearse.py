"""Ask an employee's questions through its real service, several times, and record the answers (#1192).

    python -m shaleyeah_employee.rehearse app.context_runtime tests/eval/questions.json \
        --runs 3 --output /absolute/private/recordings.json

It reads the same private files as the service, named by the same settings, and asks the model and the tool server that they
name. So it costs what those cost, and a person starts it. Use a server with made-up or permitted data: a question that asks to
submit work does submit it there. Each run is one conversation of its own, in the order of the file.
"""

from __future__ import annotations

import argparse
import asyncio
import importlib
import json
import os
import sys
import tempfile
import time
from collections.abc import Mapping
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import Any

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.answers import AnswerRules, check_answer, load_rules
from shaleyeah_evaluations.answers.cases import RECORDINGS, VERSION, summary
from shaleyeah_evaluations.answers.requirements import valid_requirements

from .agent import RoleRuntime
from .answer_guard import own_words, turn_exchange
from .context import private_file
from .model_profiles import parse_reference_config, read_private_json
from .native import last_answer
from .service.conversations import Caller
from .service.launcher import host_options, load_service

_QUESTION = {"id", "ask", "requires", "keptApart"}
_LONGEST_WAIT = 900


def load_questions(path: Path) -> list[dict[str, Any]]:
    try:
        document = json.loads(Path(path).read_text(encoding="utf-8"))
        questions = document["questions"]
        valid = all(
            set(item) <= _QUESTION and isinstance(item["ask"], str) and item["ask"].strip()
            and valid_requirements(item.get("requires", {})) and isinstance(item.get("keptApart", False), bool)
            for item in questions
        )
        names = {item["id"] for item in questions}
        if document["version"] != VERSION or not questions or len(names) != len(questions) or not valid:
            raise ValueError
        return questions
    except (OSError, KeyError, TypeError, ValueError):
        raise EvaluationError("invalid_questions") from None


def _chosen(questions: list[dict[str, Any]], only: list[str]) -> list[dict[str, Any]]:
    if set(only) - {item["id"] for item in questions}:
        raise EvaluationError("invalid_questions")
    return [item for item in questions if not only or item["id"] in only]


@dataclass
class Tape:
    """What the runtime of the last turn saw. The service itself keeps no tool result."""

    results: list[dict[str, Any]] = field(default_factory=list)
    given: list[Any] = field(default_factory=list)
    steps: list[dict[str, Any]] = field(default_factory=list)
    answer: str = ""
    instruction: str = ""
    used: dict[str, Any] = field(default_factory=dict)


def _steps(events: list[Any], started: float) -> list[dict[str, Any]]:
    """How long each step took, from the end of the one before, and how much a tool returned."""
    steps, last = [], started
    for event in events:
        if not (event.content and event.content.parts):
            continue  # The framework's own bookkeeping is no step.
        replies = event.get_function_responses()
        for reply in replies:
            size = len(json.dumps(reply.response, default=str).encode())
            steps.append({"tool": reply.name, "seconds": round(event.timestamp - last, 1), "bytes": size})
        if not replies:
            steps.append({"tool": None, "seconds": round(event.timestamp - last, 1), "bytes": 0})
        last = event.timestamp
    return steps


def _results(events: list[Any]) -> list[dict[str, Any]]:
    """What each tool was asked, and what it returned. The question often explains a refusal."""
    asked = {call.id: call.args for event in events for call in event.get_function_calls()}
    replies = [reply for event in events for reply in event.get_function_responses()]
    return [{"tool": reply.name, "arguments": asked.get(reply.id), "result": reply.response} for reply in replies]


def recorded(runtime: type[RoleRuntime], tape: Tape) -> type[RoleRuntime]:
    """The same runtime, which also keeps what each turn saw."""

    class Recorded(runtime):
        async def _turn(self, text, on_progress=None):
            tape.results, tape.given, tape.steps, tape.answer, tape.instruction = [], [], [], "", ""
            started = time.time()
            result = await super()._turn(text, on_progress)
            tape.used = self.observed()
            if result["context"] is not None:
                exchange = turn_exchange(text, result, "", own_words(self.agent))
                tape.instruction = exchange.instruction
                tape.results = _results(result["events"])
                tape.given = list(exchange.given)
            tape.steps = _steps(result["events"], started)
            tape.answer = last_answer(result["events"]) or ""
            return result

    return Recorded


async def _ask(service: Any, who: tuple[Caller, str], item: dict[str, Any], tape: Tape) -> dict[str, Any]:
    """One question, and everything that a grader needs of it. `who` is the person and the task."""
    started = time.monotonic()
    turn = await service.send(*who, item["ask"])
    turn = await service.wait(*who, turn["turnId"], _LONGEST_WAIT)
    return {
        "questionId": item["id"], "keptApart": item.get("keptApart", False), "requires": item.get("requires", {}),
        "question": item["ask"], "status": turn["status"], "code": turn["code"],
        "seconds": round(time.monotonic() - started, 1), "steps": tape.steps, "results": tape.results,
        "given": tape.given, "instruction": tape.instruction, "answer": tape.answer,
    }


async def rehearse(
    runtime: type[RoleRuntime], settings: Mapping[str, Any], model: tuple[Any, dict[str, Any]],
    questions: list[dict[str, Any]], runs: int,
) -> dict[str, Any]:
    """Every answer of every run, as the model wrote it. The service itself marks it, as it would for a person."""
    tape, records = Tape(), []
    task = read_private_json(settings["tasksFile"], 1_048_576)["tasks"][0]
    who = Caller(task["people"][0]), task["assignment"]["id"]
    with tempfile.TemporaryDirectory(prefix="rehearsal-") as folder:
        for run in range(1, runs + 1):
            state = Path(folder).resolve() / str(run)
            state.mkdir(mode=0o700)
            own = {**settings, "stateDirectory": str(state / "state"), "auditFile": str(state / "audit.jsonl"), "answerCheck": "mark"}
            file = private_file(state, "service.json")
            file.write_text(json.dumps(own))
            service = load_service(recorded(runtime, tape), str(file), *model).service
            try:
                for item in questions:
                    record = {"run": run, **await _ask(service, who, item, tape)}
                    records.append(record)
                    print(f"run {run}, {item['id']}: {record['status']} in {record['seconds']} s", file=sys.stderr)
            finally:
                await service.close()
    used = {name: tape.used[name] for name in ("model", "skills") if name in tape.used}
    return {"version": VERSION, "kind": RECORDINGS, "role": runtime.role.name, **used, "qualification": "none", "runs": runs, "recordings": records}


def _runtime(name: str) -> type[RoleRuntime]:
    """The runtime of the role, which is the only one that its module defines."""
    try:
        module = importlib.import_module(name)
    except ImportError:
        raise EvaluationError("invalid_runtime") from None
    kinds = [item for item in vars(module).values() if isinstance(item, type) and issubclass(item, RoleRuntime)]
    if len(own := [kind for kind in kinds if kind is not RoleRuntime]) != 1:
        raise EvaluationError("invalid_runtime")
    return own[0]


def _name_files(role: Any) -> None:
    """`scripts/rehearse.mts` prepares the private files, and only the role knows how its settings are called."""
    for variable, prefix, ending in (
        ("REHEARSAL_FILES", role.settings, "_CONFIG_FILE"), ("REHEARSAL_SERVER", f"{role.server}_MCP", ""),
    ):
        for purpose, value in json.loads(os.environ.pop(variable, "{}")).items():
            os.environ[f"{prefix}_{purpose}{ending}"] = value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("runtime", help="The module with the role's runtime")
    parser.add_argument("questions", type=Path)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--only", action="append", default=[], metavar="ID", help="Ask only this question. Can be repeated")
    parser.add_argument("--output", type=Path, required=True, help="A new private file for the recordings")
    given = parser.parse_args(argv)
    try:
        runtime, questions = _runtime(given.runtime), _chosen(load_questions(given.questions), given.only)
        role = runtime.role
        _name_files(role)
        settings, models = role.file("SERVICE"), role.file("MODEL")
        if not settings or not models or not 1 <= given.runs <= 20 or given.output.exists():
            raise EvaluationError("invalid_rehearsal")
        # A rehearsal comes before a qualification, so it takes a model without one. It is never a qualification itself.
        config = parse_reference_config(read_private_json(models))
        document = asyncio.run(
            rehearse(runtime, read_private_json(settings), (config, host_options(role, config)), questions, given.runs)
        )
        output = private_file(given.output.resolve().parent, given.output.name)
        output.write_text(json.dumps(document, ensure_ascii=False, default=str))
        rules = load_rules(role.answer_rules) if role.answer_rules else AnswerRules()
        print(json.dumps(summary(document["recordings"], partial(check_answer, rules=rules)), ensure_ascii=False, indent=1))
        return 0
    except EvaluationError as error:
        print(json.dumps({"errorCode": error.code}), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
