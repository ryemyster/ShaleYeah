"""A model that repeats itself, a tool that fails once, through the real service."""

import pytest
from test_role_agent import role as fixture_role

from shaleyeah_employee.agent import RoleRuntime, build_agent
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_employee.service.launcher import load_service
from shaleyeah_employee.service.rehearsal import Rehearsal

SCOPE = {"customerId": "customer-1", "employeeId": "reporter", "assetId": "asset-1", "taskId": "task-1"}
DEPTH = ("read_depth", {"well": "A"})


def assignment(task_id="task-1"):
    return {
        "contractVersion": "0.1.0", "kind": "task-assignment", "id": task_id, "revision": "r1",
        "scope": {**SCOPE, "taskId": task_id}, "outcome": "Say how deep the well is", "inputs": [],
        "status": "assigned", "requiredCapabilities": ["reading"], "constraints": [],
        "workProductRefs": [], "reviewDecisionRefs": [],
    }


def started(rehearsal, script, tool, settings=None, build_only=False, **limits):
    """The service of a role with one tool, on a model that follows this script. Or only what it is built from."""
    model = ScriptedModel("openai-compatible", script)

    class ReporterRuntime(RoleRuntime):
        role = fixture_role()

    def create_agent(config=None, *, backend_config=None, **runtime):
        return build_agent(config, runtime, name="reporter", instruction="Answer", tools=[tool])

    object.__setattr__(ReporterRuntime.role, "create_agent", create_agent)
    owner = {name: SCOPE[name] for name in ("customerId", "employeeId")}
    config = parse_reference_config(scripted_configuration(model.provider, owner, **limits))
    if build_only:
        return ReporterRuntime, config, model.options(), model
    return load_service(ReporterRuntime, rehearsal.save(settings=settings), config, model.options()).service, model


def depth_tool(answers):
    """A tool that gives these answers in turn, and then the last one again."""
    calls = []

    async def read_depth(well: str) -> dict:
        """Read the depth of a well."""
        calls.append(well)
        return answers[min(len(calls), len(answers)) - 1]

    return read_depth, calls


FOUND = {"structuredContent": {"success": True, "depth": "10000 ft"}}
BUSY = {"isError": True, "structuredContent": {"success": False, "retryable": True}}


@pytest.mark.asyncio
async def test_the_same_call_again_and_again_is_not_made_and_the_model_is_told_what_to_do(tmp_path):
    tool, calls = depth_tool([FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    running, model = started(rehearsal, [DEPTH] * 4 + ["It is 10000 ft."] * 2, tool, maxRequests=8)
    try:
        turn = await rehearsal.ask(running, "How deep is it?")
        assert (turn["status"], turn["reply"]) == ("completed", "It is 10000 ft.")
        assert calls == ["A", "A"], "a second look is fine, a third one is a loop"
        told = str(model.requests[-1])
        assert "repeated_call" in told and "You already have its result" in told
        await rehearsal.ask(running, "And now?")
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_another_argument_or_another_turn_is_no_repetition(tmp_path):
    tool, calls = depth_tool([FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    wells = [("read_depth", {"well": well}) for well in "ABC"]
    running, _ = started(rehearsal, [*wells, "One.", DEPTH, DEPTH, "Two."], tool, maxRequests=8)
    try:
        for reply in ("One.", "Two."):
            assert (await rehearsal.ask(running, "How deep are they?"))["reply"] == reply
        assert calls == ["A", "B", "C", "A", "A"]
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_tool_that_fails_once_can_be_called_again(tmp_path):
    tool, calls = depth_tool([BUSY, FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    running, model = started(rehearsal, [DEPTH, DEPTH, "It is 10000 ft."], tool)
    try:
        assert (await rehearsal.ask(running, "How deep is it?"))["status"] == "completed"
        assert len(calls) == 2 and "10000 ft" in str(model.requests[-1])
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_used_up_limit_says_so_and_the_next_question_works(tmp_path):
    """Before, the person read `model_failed`, as if the provider were at fault."""
    tool, _ = depth_tool([FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    loop = [("read_depth", {"well": str(number)}) for number in range(3)]
    running, _ = started(rehearsal, [*loop, "Short answer."], tool, maxRequests=3)
    try:
        turn = await rehearsal.ask(running, "Check every well")
        assert (turn["status"], turn["code"], turn["reply"]) == ("failed", "request_limit", None)
        assert (await rehearsal.ask(running, "Only one, please"))["reply"] == "Short answer."
    finally:
        await running.close()


@pytest.mark.asyncio
async def test_a_person_reads_that_a_step_was_only_announced(tmp_path):
    """In 49 of 2,686 recorded answers a model wrote "I'll now submit both" and stopped. Nothing runs after an answer. Asking the
    model once more in the same turn was tried and dropped: it invented a table."""
    tool, calls = depth_tool([FOUND])
    rehearsal = Rehearsal(tmp_path, assignment())
    running, model = started(rehearsal, ["I'll now read the depth."], tool)
    try:
        turn = await rehearsal.ask(running, "How deep is it?")
        assert "only announced" in turn["reply"] and (calls, len(model.requests)) == ([], 1)
    finally:
        await running.close()
