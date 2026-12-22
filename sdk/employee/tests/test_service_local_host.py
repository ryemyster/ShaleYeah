"""One operator's machine: private files decide who may talk about which task, and are read again
for every request. The last test uses a real socket and the reference command-line client."""

import asyncio
import copy
import json
import socket
from datetime import UTC, datetime, timedelta

import pytest
import uvicorn
from employee_fixture import FixtureEmployee
from test_context import employee, policy
from test_restore import SOURCE

from shaleyeah_employee.context import ContextError
from shaleyeah_employee.service.access import ServiceConfigurationError
from shaleyeah_employee.service.cli import main
from shaleyeah_employee.service.conversations import Caller, ServiceError
from shaleyeah_employee.service.local_host import load_local_service

JANE, TOKEN = "geologist.jane", "local-token-for-jane-0123456789abcdef"


def later(hours=1):
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat()


class Operator:
    """Writes the private files that a person would write by hand."""

    def __init__(self, root):
        self.root = root
        self.private("token", TOKEN)
        self.private("policy.json", json.dumps({**policy(), "budget": {
            "maxItems": 16, "maxBytes": 65536, "maxTokens": 16000}}))
        scope, _, task = employee("reporter")
        self.task = {
            "assignment": task,
            "people": [JANE],
            "expiresAt": later(),
            "revoked": False,
            "sources": {
                "usagePolicies": [{"id": "policy.operator-data", "version": "r1"}],
                "accessClassifications": ["restricted"],
                "retentionExpiresAt": later(),
            },
        }
        self.owner = {"customerId": scope["customerId"], "employeeId": scope["employeeId"]}
        self.id = scope["taskId"]
        self.config = {
            "version": "0.1.0",
            "bind": {"host": "127.0.0.1", "port": 8090},
            "allowedHosts": ["127.0.0.1:8090"],
            "allowedOrigins": [],
            "stateDirectory": str(root / "state"),
            "auditFile": str(root / "audit.jsonl"),
            "contextPolicyFile": str(root / "policy.json"),
            "tasksFile": str(root / "tasks.json"),
            "signIn": {"mode": "local", "people": {JANE: f"file:{root / 'token'}"}},
        }
        self.save()

    def private(self, name, text):
        file = self.root / name
        file.write_text(text)
        file.chmod(0o600)
        return str(file)

    def save(self, **changes):
        self.config.update(changes)
        self.private("tasks.json", json.dumps({"version": "0.1.0", "tasks": [self.task]}))
        return self.private("service.json", json.dumps(self.config))

    def load(self, worker, reviews=None):
        async def status(task_id):
            return reviews or []

        return load_local_service(
            self.save(), name="geologist", owner=self.owner, open_runtime=worker.open, reviews=status
        )

    def audit(self):
        return [json.loads(line) for line in (self.root / "audit.jsonl").read_text().splitlines()]


async def ask(service, operator, text="Is the depth unit FT?"):
    turn = await service.send(Caller(JANE), operator.id, text)
    return await service.wait(Caller(JANE), operator.id, turn["turnId"], 20)


@pytest.mark.asyncio
async def test_a_change_to_the_private_files_takes_effect_on_the_next_request(tmp_path):
    operator, worker = Operator(tmp_path), FixtureEmployee()
    service = operator.load(worker).service
    try:
        assert (await ask(service, operator))["reply"] == "Noted: Is the depth unit FT?"
        assert await service.tasks(Caller(JANE)) == [
            {"taskId": operator.id, "outcome": operator.task["assignment"]["outcome"]}
        ]
        asked = len(worker.requests)
        for change in ({"people": ["geologist.omar"]}, {"revoked": True}, {"expiresAt": later(-1)}):
            good = {name: operator.task[name] for name in change}
            operator.task.update(change)
            operator.save()
            with pytest.raises(ServiceError, match="access_denied"):
                await ask(service, operator)
            assert await service.tasks(Caller(JANE)) == []
            operator.task.update(good)
        (tmp_path / "tasks.json").chmod(0o644)
        with pytest.raises(ServiceError, match="unavailable"):
            await ask(service, operator)
        assert len(worker.requests) == asked
        operator.save()
        assert (await ask(service, operator, "what did I ask?"))["reply"].endswith("depth unit FT?")
        events = operator.audit()
        assert [event["decision"] for event in events].count("deny") == 4
        assert all(event["at"].endswith("Z") for event in events)
        assert (tmp_path / "audit.jsonl").stat().st_mode & 0o777 == 0o600
    finally:
        await service.close()


@pytest.mark.asyncio
async def test_a_changed_assignment_needs_a_new_task_instead_of_rewriting_history(tmp_path):
    operator = Operator(tmp_path)
    service = operator.load(FixtureEmployee()).service
    try:
        await ask(service, operator)
        operator.task["assignment"]["revision"] = "r2"
        operator.save()
        result = await ask(service, operator)
        assert (result["status"], result["code"]) == ("failed", "revision_mismatch")
    finally:
        await service.close()


@pytest.mark.asyncio
async def test_the_employee_may_use_only_sources_that_the_task_permits(tmp_path):
    operator = Operator(tmp_path)
    host = operator.load(FixtureEmployee()).service.host
    catalog = await host.catalog(operator.id)
    evidence = copy.deepcopy(SOURCE["evidence"])
    evidence["asOf"] = datetime.now(UTC).isoformat()
    try:
        assert (await catalog._source(evidence))["allowed"] is True
        for change in ({"accessClassification": "public"}, {"usagePolicy": {"id": "policy.other", "version": "r1"}}):
            with pytest.raises(ContextError, match="access_denied"):
                await catalog._source({**evidence, **change})
        with pytest.raises(ContextError, match="access_denied"):
            await catalog._authorize("export")
    finally:
        await catalog.close()


def test_unsafe_settings_stop_startup(tmp_path):
    operator = Operator(tmp_path)
    good = dict(operator.config)
    oauth = {"mode": "oauth", "issuer": "https://id.example/", "resource": "https://g.example/mcp",
             "jwksUrl": "https://id.example/jwks", "people": {"sub": JANE}}
    for change in (
        {"bind": {"host": "0.0.0.0", "port": 8090}},
        {"allowedHosts": []},
        {"allowedHosts": ["*"]},
        {"signIn": {"mode": "none"}},
        {"signIn": {"mode": "local", "people": {}}},
        {"signIn": {"mode": "local", "people": {JANE: TOKEN}}},
        {"signIn": {**oauth, "issuer": "http://id.example/"}},
        {"stateDirectory": "relative"},
        {"version": "9"},
        {"approveAutomatically": True},
    ):
        operator.config = {**good, **change}
        with pytest.raises(ServiceConfigurationError):
            operator.load(FixtureEmployee())
    operator.config = {**good, "signIn": oauth, "bind": {"host": "0.0.0.0", "port": 8090}}
    remote = operator.load(FixtureEmployee())
    assert remote.listen["host"] == "0.0.0.0", "a remote service signs people in with OAuth2"
    remote.service.release()
    foreign = {**operator.owner, "customerId": "someone-else"}
    operator.owner = foreign
    host = operator.load(FixtureEmployee()).service.host
    with pytest.raises(ServiceError, match="access_denied"):
        asyncio.run(host.authorize(Caller(JANE), operator.id))


@pytest.mark.asyncio
async def test_the_command_line_client_talks_to_a_real_listener(tmp_path, capsys):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    operator = Operator(tmp_path)
    operator.config.update(bind={"host": "127.0.0.1", "port": port}, allowedHosts=[f"127.0.0.1:{port}"])
    pending = [{"reviewId": "review-1", "state": "awaiting-review", "packetDigest": "a" * 64}]
    loaded = operator.load(FixtureEmployee(), pending)
    server = uvicorn.Server(uvicorn.Config(loaded.application, **loaded.listen))
    serving = asyncio.create_task(server.serve())
    while not server.started:
        await asyncio.sleep(0.01)
    options = ["--url", f"http://127.0.0.1:{port}", "--token-file", str(tmp_path / "token")]

    async def cli(*arguments):
        code = await asyncio.to_thread(main, [*options, *arguments])
        return code, capsys.readouterr()

    try:
        code, shown = await cli("tasks")
        assert code == 0 and operator.id in shown.out, shown.err
        code, shown = await cli("ask", operator.id, "check the log")
        assert code == 0 and shown.out.strip() == "The log starts at 0 FT."
        assert "read_log" in shown.err
        code, shown = await cli("ask", operator.id, "approve this for me")
        assert code == 1 and "review" in shown.err
        code, shown = await cli("reviews", operator.id)
        assert code == 0 and "review-1" in shown.out and "awaiting-review" in shown.out
        code, shown = await cli("ask", "task.unknown", "hello")
        assert code == 1 and "access_denied" in shown.err and TOKEN not in shown.err
    finally:
        server.should_exit = True
        await serving
