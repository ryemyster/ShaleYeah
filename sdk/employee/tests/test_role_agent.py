"""What every employee gets from the shared builder, whatever its role is."""

import json
from types import SimpleNamespace

import pytest
from employee_fixture import FixtureEmployee
from shaleyeah_mcp import MCPClientConfig, MCPClientError
from test_models import configuration
from test_restore import seeded

from shaleyeah_employee.agent import EmployeeRole, RoleRuntime, build_agent
from shaleyeah_employee.context import ContextError
from shaleyeah_employee.credentials import CredentialError
from shaleyeah_employee.models import ModelProviderError, parse_reference_config
from shaleyeah_employee.review import EmployeeReviewSupervisor
from shaleyeah_employee.role_tools import without_text_copy

MODEL_KEY = "model-key-fixture-value"
BEARER = "backend-bearer-fixture-value"


class Recorder:
    """Stands in for the runtime's context hooks and for the event sink."""

    def __init__(self, owner):
        self.seen, self.context = [], {"scope": owner}

    async def before_model(self, callback_context, llm_request):
        self.seen.append("context")

    def before_tool(self, tool, args, tool_context):
        self.seen.append("task")

    async def after_tool(self, tool, args, tool_context, tool_response):
        self.seen.append("evidence")

    async def before_dispatch(self, request):
        self.seen.append("dispatch")

    async def emit(self, kind, status, **details):
        self.seen.append(f"{kind} {status}")
        return {"eventId": "event-1"}


def turn(requests=0):
    return SimpleNamespace(state={"temp:model_requests": requests}, invocation_id="turn-1")


async def before_model(agent, context):
    """What ADK does: call each hook in order, and stop at the first answer or error."""
    for hook in agent.before_model_callback:
        answer = hook(callback_context=context, llm_request=None)
        if hasattr(answer, "__await__"):
            answer = await answer
        if answer is not None:
            return answer


def built(**role):
    config = parse_reference_config(configuration())
    recorder = Recorder(config.agent["owner"])
    runtime = {"events": recorder, "context_hooks": recorder}
    role = {"name": "reporter", "instruction": "Answer", "tools": [], **role}
    return build_agent(config, runtime, **role), recorder, config


@pytest.mark.asyncio
async def test_a_limit_is_checked_before_context_is_read_or_a_model_call_is_announced():
    agent, recorder, config = built()
    await before_model(agent, turn())
    assert recorder.seen == ["context", "model started"]
    recorder.seen.clear()
    with pytest.raises(ModelProviderError, match="budget"):
        await before_model(agent, turn(requests=config.agent["limits"]["maxRequests"]))
    assert recorder.seen == []


@pytest.mark.asyncio
async def test_a_role_adds_its_own_hooks_after_the_safety_hooks():
    seen = []

    def own(callback_context, llm_request):
        seen.append("own")
        return "stopped by the role"

    agent, recorder, config = built(before_model_callback=own, after_tool_callback=[own])
    assert await before_model(agent, turn()) == "stopped by the role"
    assert recorder.seen == ["context"], "a call that the role stopped is not announced"
    assert agent.before_tool_callback[0] == recorder.before_tool, "the task is named before equal calls are counted"
    assert agent.after_tool_callback.index(own) > agent.after_tool_callback.index(recorder.after_tool)
    with pytest.raises(ModelProviderError, match="budget"):
        await before_model(agent, turn(requests=config.agent["limits"]["maxRequests"]))
    assert seen == ["own"]


@pytest.mark.parametrize("reserved", [{"model": "another"}, {"include_contents": "default"}])
def test_a_role_cannot_replace_the_model_or_bring_back_old_conversations(reserved):
    with pytest.raises(TypeError):
        built(**reserved)


def test_a_misspelled_runtime_option_is_refused_instead_of_ignored():
    with pytest.raises(TypeError, match="context_hook"):
        build_agent(None, {"context_hook": object()}, name="reporter", instruction="Answer")


def test_an_agent_without_a_runtime_keeps_its_limits_and_the_framework_history():
    agent = build_agent(
        parse_reference_config(configuration()), {}, name="reporter", instruction="Answer"
    )
    assert agent.include_contents == "default"
    context = turn(requests=9)
    agent.before_agent_callback[0](context)
    assert context.state["temp:model_requests"] == 0
    assert len(agent.before_model_callback) == 1


def role(worker=None, backend=None):
    async def token():
        return BEARER

    return EmployeeRole(
        name="reporter",
        settings="FIXTURE",
        server="FIXTURE_SERVER",
        evaluation="eval.reporter",
        create_agent=(worker or FixtureEmployee()).agent,
        backend=lambda: backend or MCPClientConfig(endpoint="https://fixture.invalid/mcp", credential=token),
        supervisor=lambda config: EmployeeReviewSupervisor(config, execution_tool="save_finding"),
        attached_rules="Never fill a missing value from an attached tool.",
    )


@pytest.mark.asyncio
async def test_a_role_runtime_needs_only_the_role(tmp_path):
    worker = FixtureEmployee()

    class ReporterRuntime(RoleRuntime):
        role = role(worker)

    catalog, *_ = await seeded(tmp_path / "context")
    runtime = await ReporterRuntime.open(
        catalog, parse_reference_config(configuration()), **worker.native()
    )
    try:
        assert runtime.app_name.startswith("reporter_")
        turn = await runtime.converse("check the log", subject_id="geologist.jane")
        assert (turn["status"], turn["reply"]) == ("completed", "The log starts at 0 FT.")
        with pytest.raises(ContextError, match="secret_in_context"):
            await runtime.guard_content({"text": BEARER})
    finally:
        await runtime.close()


@pytest.fixture
def host(tmp_path, monkeypatch):
    for name in ("FIXTURE_CREDENTIAL_CONFIG_FILE", "FIXTURE_SERVER_MCP_ACCESS_TOKEN_REF",
                 "FIXTURE_SERVER_MCP_ACCESS_TOKEN_FILE"):
        monkeypatch.delenv(name, raising=False)

    def private(name, text):
        path = tmp_path / name
        path.write_text(text)
        path.chmod(0o600)
        return path

    return private


def configure(host, tmp_path, monkeypatch):
    audit = tmp_path / "credential-audit.jsonl"
    settings = host("credentials.json", json.dumps({"version": "0.1.0", "auditFile": str(audit)}))
    monkeypatch.setenv("FIXTURE_CREDENTIAL_CONFIG_FILE", str(settings))
    return audit


def test_without_a_credential_configuration_private_files_are_used(host):
    assert role().credential_options(parse_reference_config(configuration())) == {}


@pytest.mark.asyncio
async def test_model_and_server_credentials_share_the_audited_resolver(host, tmp_path, monkeypatch):
    audit = configure(host, tmp_path, monkeypatch)
    key, token = host("model-key", MODEL_KEY), host("bearer", BEARER)
    monkeypatch.setenv("FIXTURE_SERVER_MCP_ACCESS_TOKEN_REF", f"file:{token}")
    config = parse_reference_config(configuration())
    options, owner = role().credential_options(config), config.agent["owner"]
    assert await options["resolve_credential"](owner, f"file:{key}", "agent") == MODEL_KEY
    assert await options["backend_config"].credential() == BEARER
    with pytest.raises(CredentialError, match="credential_denied"):
        await options["resolve_credential"]({**owner, "employeeId": "another"}, f"file:{key}", "agent")
    lines = audit.read_text()
    assert [json.loads(line)["purpose"] for line in lines.splitlines()] == ["agent", "mcp"]
    assert MODEL_KEY not in lines and BEARER not in lines


@pytest.mark.asyncio
async def test_a_bearer_reference_for_another_employee_is_denied(host, tmp_path, monkeypatch):
    configure(host, tmp_path, monkeypatch)
    monkeypatch.setenv("FIXTURE_SERVER_MCP_ACCESS_TOKEN_REF", "secret:vault/other-customer/other/bearer")
    options = role().credential_options(parse_reference_config(configuration()))
    with pytest.raises(MCPClientError, match="authentication"):
        await options["backend_config"].credential()


def test_ambiguous_or_incomplete_credentials_stop_startup(host, tmp_path, monkeypatch):
    config = parse_reference_config(configuration())
    monkeypatch.setenv("FIXTURE_SERVER_MCP_ACCESS_TOKEN_REF", "file:/private/token")
    with pytest.raises(MCPClientError):  # A reference needs a configured resolver.
        role().credential_options(config)
    configure(host, tmp_path, monkeypatch)
    with pytest.raises(MCPClientError):  # The owner comes from the model profile.
        role().credential_options(None)
    monkeypatch.setenv("FIXTURE_SERVER_MCP_ACCESS_TOKEN_FILE", "/private/token")
    with pytest.raises(MCPClientError):  # Two bearer sources: refuse to guess.
        role().credential_options(config)


def test_the_agent_for_the_command_line_reads_its_model_from_a_private_file(host, monkeypatch):
    monkeypatch.delenv("FIXTURE_MODEL_CONFIG_FILE", raising=False)
    monkeypatch.delenv("FIXTURE_EVENT_CONFIG_FILE", raising=False)
    assert role().configured_agent().model.model == "unconfigured"
    file = host("models.json", json.dumps(configuration()))
    monkeypatch.setenv("FIXTURE_MODEL_CONFIG_FILE", str(file))
    assert role().configured_agent().model.model == "gemini-fixture-001"
    file.chmod(0o644)
    with pytest.raises(ModelProviderError):
        role().configured_agent()


def test_a_success_reaches_the_model_once_and_a_failure_keeps_its_text():
    text = [{"type": "text", "text": "{}"}]
    success = {"structuredContent": {"success": True, "analysis": {}}, "content": text}
    assert without_text_copy(success) == {"structuredContent": {"success": True, "analysis": {}}}
    assert success["content"] == text, "the receipt of the client is not changed"
    for failure in (
        {**success, "isError": True},
        {"structuredContent": {"success": False}, "content": text},
        {"content": text},
    ):
        assert without_text_copy(failure) == failure
