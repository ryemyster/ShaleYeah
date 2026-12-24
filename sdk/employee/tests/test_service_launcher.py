"""One launcher starts any role as a service, or stops with an error that says why."""

import json

import pytest
from employee_fixture import FixtureEmployee
from shaleyeah_mcp import MCPClientConfig, MCPClientError
from test_models import configuration
from test_role_agent import role
from test_service_local_host import Operator, ask

from shaleyeah_employee.agent import RoleRuntime
from shaleyeah_employee.context import ContextError
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.service import launcher
from shaleyeah_employee.service.access import ServiceConfigurationError
from shaleyeah_employee.tool_bindings import ToolBindingError


def runtime(worker=None, backend=None):
    class ReporterRuntime(RoleRuntime):
        pass

    ReporterRuntime.role = role(worker, backend)
    return ReporterRuntime


@pytest.fixture
def started(tmp_path, monkeypatch):
    """The environment of a complete start, and what `launch` would have served."""
    operator, served = Operator(tmp_path), []
    models = operator.private("models.json", json.dumps(configuration()))
    for name in ("CREDENTIAL", "TOOLS", "MEMORY", "EVENT"):
        monkeypatch.delenv(f"FIXTURE_{name}_CONFIG_FILE", raising=False)
    monkeypatch.setenv("FIXTURE_SERVICE_CONFIG_FILE", operator.save())
    monkeypatch.setenv("FIXTURE_MODEL_CONFIG_FILE", models)
    monkeypatch.setattr(launcher, "serve", served.append)
    return operator, served


@pytest.mark.asyncio
async def test_a_role_answers_through_the_shared_launcher(tmp_path):
    operator, worker = Operator(tmp_path), FixtureEmployee()
    config = parse_reference_config(configuration())
    service = launcher.load_service(runtime(worker), operator.save(), config, worker.native()).service
    try:
        assert (await ask(service, operator))["reply"] == "Noted: Is the depth unit FT?"
        assert (await ask(service, operator, "what did I ask?"))["reply"].endswith("depth unit FT?")
        turn = await ask(service, operator, "approve this for me")
        assert (turn["status"], turn["code"]) == ("review-required", "approval_required")
        assert worker.saved == []
    finally:
        await service.close()


@pytest.mark.parametrize("missing", ["SERVICE", "MODEL"])
def test_a_missing_setting_stops_startup_and_is_named(started, monkeypatch, missing):
    monkeypatch.delenv(f"FIXTURE_{missing}_CONFIG_FILE")
    with pytest.raises(SystemExit, match="FIXTURE_SERVICE_CONFIG_FILE and FIXTURE_MODEL_CONFIG_FILE"):
        launcher.launch(runtime())
    assert started[1] == []


def test_a_complete_start_serves_with_the_attached_tools(started, monkeypatch):
    operator, served = started
    empty = {"version": "0.1.0", "revision": "r1", "owner": operator.owner, "servers": []}
    monkeypatch.setenv("FIXTURE_TOOLS_CONFIG_FILE", operator.private("tools.json", json.dumps(empty)))
    launcher.launch(runtime())
    assert served[0].listen["host"] == "127.0.0.1"
    served[0].service.release()
    other = {**empty, "owner": {**operator.owner, "employeeId": "economist"}}
    monkeypatch.setenv("FIXTURE_TOOLS_CONFIG_FILE", operator.private("tools.json", json.dumps(other)))
    with pytest.raises(ToolBindingError):
        launcher.launch(runtime())
    assert len(served) == 1


def test_unsafe_service_or_memory_settings_stop_startup(started, monkeypatch, tmp_path):
    operator, served = started
    monkeypatch.setenv("FIXTURE_MEMORY_CONFIG_FILE", operator.private("memory.json", "{}"))
    with pytest.raises(ContextError):
        launcher.launch(runtime())
    monkeypatch.delenv("FIXTURE_MEMORY_CONFIG_FILE")
    (tmp_path / "service.json").chmod(0o644)
    with pytest.raises(ServiceConfigurationError):
        launcher.launch(runtime())
    assert served == []


@pytest.mark.asyncio
async def test_without_a_resolver_an_attached_server_needs_a_private_file(tmp_path):
    token = Operator(tmp_path).private("tool-token", "t" * 40)
    assert await launcher.file_credential({}, f"file:{token}", "tool") == "t" * 40
    with pytest.raises(MCPClientError, match="authentication"):
        await launcher.file_credential({}, "secret:vault/a/b/c", "tool")


@pytest.mark.asyncio
async def test_reviews_come_from_the_server_and_an_outage_is_reported():
    async def token():
        return "fixture"

    backend = MCPClientConfig(endpoint="https://fixture.invalid/mcp", credential=token)
    receipt = {"reviewId": "review-1", "state": "awaiting-review", "packetDigest": "a" * 64}

    async def answer(config, name, arguments):
        assert (config, name, arguments) == (backend, "get_review_status", {})
        return {"isError": False, "structuredContent": {"success": True, "analysis": receipt}}

    async def outage(config, name, arguments):
        raise MCPClientError("backend_unavailable", "retryable")

    supervisor = role().supervisor(backend)
    supervisor.client = answer
    assert await launcher.review_requests(supervisor)("task") == [receipt]
    supervisor.client = outage
    with pytest.raises(MCPClientError):
        await launcher.review_requests(supervisor)("task")


def event_settings(operator, **scope):
    assignment = operator.task["assignment"]
    context = {
        "runId": "service.fixture", "traceId": "a" * 32, "qualification": "fixture",
        "scope": {**assignment["scope"], **scope}, "taskRevision": assignment["revision"],
    }
    return operator.private("events.json", json.dumps({
        "version": "0.1.0", "context": context, "producer": {"id": "reporter", "version": "1"},
        "jsonlFile": str(operator.root / "events.jsonl"), "required": True, "timeoutMs": 5000,
    }))


@pytest.mark.asyncio
async def test_the_hosts_event_settings_reach_the_employee_and_its_tool_server(
    started, monkeypatch
):
    operator, served = started
    worker = FixtureEmployee()
    monkeypatch.setenv("FIXTURE_EVENT_CONFIG_FILE", event_settings(operator))
    reporter = runtime(worker)
    monkeypatch.setattr(type(reporter.role), "credential_options", lambda *_: worker.native())
    launcher.launch(reporter)
    service = served[0].service
    try:
        assert (await ask(service, operator))["status"] == "completed"
        lines = (operator.root / "events.jsonl").read_text().splitlines()
        kinds = {json.loads(line)["eventType"] for line in lines}
        assert {"agent", "context", "model"} <= kinds
    finally:
        await service.close()


@pytest.mark.asyncio
async def test_event_settings_for_another_task_stop_the_turn_instead_of_mislabelling_it(
    started, monkeypatch
):
    operator, served = started
    worker = FixtureEmployee()
    monkeypatch.setenv("FIXTURE_EVENT_CONFIG_FILE", event_settings(operator, taskId="task.other"))
    reporter = runtime(worker)
    monkeypatch.setattr(type(reporter.role), "credential_options", lambda *_: worker.native())
    launcher.launch(reporter)
    service = served[0].service
    try:
        turn = await ask(service, operator)
        assert (turn["status"], turn["code"]) == ("failed", "scope_mismatch")
        assert worker.requests == []
    finally:
        await service.close()
