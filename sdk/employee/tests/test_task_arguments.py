"""A conversation is about one task, and the runtime knows which. A call that leaves it out is still made."""

import json

import pytest
from google.adk.tools import FunctionTool
from test_restore import seeded
from test_role_agent import role as fixture_role
from test_tool_bindings import OWNER

from shaleyeah_employee.agent import RoleRuntime, build_agent
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration


async def opened(root, script):
    """An employee whose tool is about a task, on a model that follows the script, and the calls that reached the tool."""
    calls, model = [], ScriptedModel("openai-compatible", script)

    async def read_inputs(task_id: str, task_revision: str, view: str = "all") -> dict:
        """Read the inputs of the task."""
        calls.append((task_id, task_revision, view))
        return {"structuredContent": {"success": True, "analysis": {"view": view}}}

    async def find(task_id: str) -> dict:
        """Look for another task."""
        calls.append(task_id)
        return {"found": True}

    def create_agent(config=None, *, backend_config=None, **runtime):
        tools = [read_inputs, FunctionTool(find)]
        return build_agent(config, runtime, name="reporter", instruction="Answer", tools=tools)

    class ReporterRuntime(RoleRuntime):
        role = fixture_role()

    object.__setattr__(ReporterRuntime.role, "create_agent", create_agent)
    catalog, *_ = await seeded(root / "context")
    config = parse_reference_config(scripted_configuration(model.provider, OWNER))
    return await ReporterRuntime.open(catalog, config, **model.options()), model, calls, catalog


@pytest.mark.asyncio
async def test_the_runtime_names_its_own_task_if_the_model_left_it_out(tmp_path):
    """In a rehearsal a model left out the revision three times, and then told the person that it is not known."""
    script = [("read_inputs", {}), ("read_inputs", {"task_id": "", "view": "short"}), ("find", {}), "Done"]
    runtime, model, calls, catalog = await opened(tmp_path, script)
    try:
        turn = await runtime.converse("What is there?", subject_id="geologist.jane")
        assert (turn["status"], turn["reply"]) == ("completed", "Done")
        task = await catalog._task()
        assert calls == [(task["id"], task["revision"], "all"), (task["id"], task["revision"], "short")]
        declared = {item["function"]["name"]: item["function"]["parameters"] for item in model.requests[0]["tools"]}
        assert declared["read_inputs"]["required"] == ["task_id", "task_revision"], "without them a model called other names"
        assert "mandatory" in json.dumps(model.requests[-1]), "the other tool is not about the task of the conversation"
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_task_that_the_model_does_name_is_passed_on_for_the_server_to_refuse(tmp_path):
    asked = {"task_id": "task.other", "task_revision": "r9"}
    runtime, model, calls, _ = await opened(tmp_path, [("read_inputs", asked), "Done"])
    try:
        await runtime.converse("Read another task", subject_id="geologist.jane")
        assert calls == [("task.other", "r9", "all")]
        assert "task.other" in json.dumps(model.requests[-1])
    finally:
        await runtime.close()
