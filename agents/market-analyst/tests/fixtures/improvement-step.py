"""What the Market Analyst keeps from its reviews: memory (#909).

Usage: improvement-step.py SETTINGS_FILE. The packets come from the real Market.
The reviewer's part runs through the same commands that a person types. Only the model is scripted.
"""

import asyncio
import contextlib
import io
import json
import os
import sys
from pathlib import Path

from shaleyeah_employee import memory
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_employee.service.launcher import load_service
from shaleyeah_employee.service.rehearsal import Rehearsal, private_file

from app.context_runtime import MarketAnalystRuntime


def command(program, *arguments):
    """Run a reviewer's command and return its exit code and its JSON."""
    shown = io.StringIO()
    with contextlib.redirect_stdout(shown), contextlib.redirect_stderr(io.StringIO()):
        code = program.main([str(item) for item in arguments])
    text = shown.getvalue().strip()
    return code, json.loads(text) if text else None


class Reviewer:
    def __init__(self, root, scope, subject):
        self.root = root
        self.owner = {name: scope[name] for name in ("customerId", "employeeId")}
        directory = root / "memory"
        self.file = private_file(
            root / "memory.json",
            {
                "version": "0.1.0",
                "owner": self.owner,
                "directory": str(directory),
                "auditFile": str(directory / "audit.jsonl"),
                "localReviewer": {"uid": os.getuid(), "subjectId": subject},
                "reviewerIds": [subject],
                "sources": [
                    {
                        "usagePolicy": {"id": "policy.operator-data", "version": "r1"},
                        "export": False,
                    }
                ],
                "policy": {"id": "policy.employee-memory", "version": "r1"},
                "retention": {
                    "policy": {"id": "policy.memory-retention", "version": "r1"},
                    "seconds": 3600,
                },
                "maxEntries": 10,
                "maxRecalled": 4,
            },
        )

    def memory(self, *arguments):
        return command(memory, "--settings", self.file, *arguments)


async def later_task(settings, reviewer, name, question, **changes):
    """Ask one question in a new task that has no source of its own. Returns what the model was sent."""
    root = Path(settings["root"]) / name
    root.mkdir(mode=0o700)
    scope = {**settings["scope"], "taskId": f"task.{name}", **changes.pop("scope", {})}
    task = {
        "contractVersion": "0.1.0",
        "kind": "task-assignment",
        "id": scope["taskId"],
        "revision": "r1",
        "scope": scope,
        "outcome": "Use what was approved before",
        "inputs": [],
        "status": "assigned",
        "requiredCapabilities": ["market.scenario"],
        "constraints": ["No trades, contracts, bids or capital authority"],
        "workProductRefs": [],
        "reviewDecisionRefs": [],
    }
    model = ScriptedModel("openai-compatible", ["Answered from the context."])
    config = parse_reference_config(scripted_configuration(model.provider, reviewer.owner))
    remembered = memory.load_employee_memory(reviewer.file, reviewer.owner)
    rehearsal = Rehearsal(root, task)
    rehearsal.task["sources"].update(changes)
    options = {**model.options(), "memory": remembered}
    service = load_service(MarketAnalystRuntime, rehearsal.save(), config, options).service
    try:
        turn = await rehearsal.ask(service, question)
        assert turn["status"] == "completed", turn
    finally:
        await service.close()
        remembered.close()
    return json.dumps(model.requests[0])


async def approved_work(settings, reviewer):
    code, kept = reviewer.memory("remember", settings["approved"])
    assert code == 0, "the reviewer can keep the approved packet"
    question = "Which future commercial assumptions did the earlier approved packet use?"
    seen = await later_task(settings, reviewer, "same-asset", question)
    assert kept["id"] in seen and "future commercial assumptions" in seen
    other = await later_task(
        settings, reviewer, "other-asset", question, scope={"assetId": "asset-other"}
    )
    assert kept["id"] not in other, "a finding stays with its asset"
    withdrawn = await later_task(settings, reviewer, "withdrawn", question, usagePolicies=[])
    assert kept["id"] not in withdrawn, "without the right to the source, the finding is not used"

    assert reviewer.memory("forget", kept["id"])[0] == 0
    gone = await later_task(settings, reviewer, "forgotten", question)
    assert kept["id"] not in gone
    return {"remembered": kept["id"]}


async def main():
    settings = json.loads(Path(sys.argv[1]).read_text())
    reviewer = Reviewer(Path(settings["root"]), settings["scope"], settings["reviewer"])
    print(json.dumps(await approved_work(settings, reviewer)))


asyncio.run(main())
