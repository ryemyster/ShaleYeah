"""A model is accepted for a role only with proof: tool-call conformance plus the role's
own qualification decision, both bound to the exact profile (#816)."""

import copy
import datetime
import json

import httpx
import pytest
from test_model_adapters import answer, family, model
from test_model_profiles import configuration, profile

from shaleyeah_employee.model_conformance import CHECKS, main, run_conformance
from shaleyeah_employee.model_profiles import ModelProviderError
from shaleyeah_employee.model_qualification import (
    profile_hash,
    qualification_record,
    read_private_config,
)

NOW = datetime.datetime(2027, 1, 1, tzinfo=datetime.UTC)


def behaves(body, fault=None):
    """A scripted OpenAI-compatible model: correct, or with one specific fault."""
    return {**_behaves(body, fault), "model": body["model"]}


def _behaves(body, fault):
    messages = body["messages"]
    if messages[-1]["role"] == "tool":
        depth = json.loads(messages[-1]["content"])["depth"]
        text = "The depth is unknown" if fault == "ignores-results" else f"The depth is {depth} FT"
        return answer("openai-compatible", text=text)
    prompt = messages[-1]["content"]
    if "without calling" in prompt and fault != "always-calls":
        return answer("openai-compatible", text="READY")
    if fault == "never-calls":
        return answer("openai-compatible", text='lookup_depth(well_id="W-1")')
    arguments = {"well_id": "W-1", "unit": "FT"}
    if fault == "invalid-arguments":
        arguments = {"well_id": "W-1", "unit": "yards"}
    name = "save_finding" if fault == "wrong-tool" else "lookup_depth"
    return answer("openai-compatible", tool=(name, arguments))


def scripted(fault=None, value=None):
    async def respond(request):
        return httpx.Response(200, json=behaves(json.loads(request.content), fault))

    return model(value or family("openai-compatible"), respond)


@pytest.mark.asyncio
async def test_a_reliable_model_passes_every_check_and_the_report_names_what_was_tested():
    report = await run_conformance(scripted(), repeats=2, clock=lambda: NOW)
    assert report["status"] == "passed" and [item["id"] for item in report["checks"]] == [*CHECKS, "answers-as-the-configured-model"]
    assert report["profileHash"] == profile_hash(family("openai-compatible"))
    assert report["model"] == {"provider": "openai-compatible", "id": "fixture-model-001", "revision": "fixture-001"}
    assert report["reportedRevision"] == "fixture-model-001" and report["residency"] == "on-premises"
    assert "fixture-credential-value" not in json.dumps(report)


@pytest.mark.asyncio
@pytest.mark.parametrize("fault, check", [
    ("never-calls", "calls-the-right-tool"), ("invalid-arguments", "calls-the-right-tool"),
    ("wrong-tool", "calls-the-right-tool"), ("ignores-results", "uses-the-tool-result"),
    ("always-calls", "answers-without-a-tool"),
])
async def test_an_unreliable_tool_caller_fails_the_named_check(fault, check):
    report = await run_conformance(scripted(fault), repeats=1, clock=lambda: NOW)
    assert report["status"] == "failed"
    assert check in [item["id"] for item in report["checks"] if not item["passed"]]


@pytest.mark.asyncio
async def test_an_outage_is_an_error_and_not_a_failed_or_passed_model():
    async def respond(_request):
        return httpx.Response(503)

    with pytest.raises(ModelProviderError) as error:
        await run_conformance(model(family("openai-compatible"), respond), repeats=1)
    assert error.value.code == "model_unavailable"


def decision(value, **changes):
    result = {
        "schemaVersion": "0.1.0", "kind": "qualification-decision", "status": "passed", "qualification": "live",
        "profileRef": {"id": "eval.geologist", "version": "r3"},
        "candidate": {"model": {"provider": value["provider"], "id": value["model"], "revision": value["modelRevision"]}},
        "expiresAt": "2027-06-01T00:00:00Z",
    }
    return {**result, **changes}


async def passed_report(value):
    return await run_conformance(scripted(value=value), repeats=1, clock=lambda: NOW)


@pytest.mark.asyncio
async def test_a_record_needs_passed_current_evidence_for_this_exact_profile():
    value = profile()
    report = await passed_report(value)
    assert qualification_record(value, report, decision(value), clock=lambda: NOW)["profileHash"] == profile_hash(value)
    failed = {**report, "status": "failed"}
    stale = decision(value, expiresAt="2026-01-01T00:00:00Z")
    another = decision({**value, "model": "another-model-001"})
    for bad_report, bad_decision in (
        (failed, decision(value)), (report, decision(value, status="blocked")), (report, stale), (report, another),
        ({**report, "profileHash": "0" * 64}, decision(value)), (report, None),
        ({**report, "suite": {"id": "tool-call-conformance", "version": "0"}}, decision(value)),
    ):
        with pytest.raises(ModelProviderError) as error:
            qualification_record(value, bad_report, bad_decision, clock=lambda: NOW)
        assert error.value.code == "model_unqualified"


def private(directory, name, value):
    path = directory / name
    path.write_text(json.dumps(value))
    path.chmod(0o600)
    return str(path)


@pytest.mark.asyncio
async def test_a_profile_loads_only_with_its_own_qualification_record(tmp_path):
    config = configuration()
    report = await passed_report(config["agent"])
    record = qualification_record(config["agent"], report, decision(config["agent"]), clock=lambda: NOW)
    config["qualificationFile"] = private(tmp_path, "qualification.json", record)
    options = {"eval_profile": "eval.geologist", "clock": lambda: NOW}
    loaded = read_private_config(private(tmp_path, "models.json", config), **options)
    assert loaded.agent["model"] == "fixture-model-001"

    changed = copy.deepcopy(config)
    changed["agent"]["model"] = changed["agent"]["model"].replace("001", "002")
    for name, value, extra in (
        ("changed.json", changed, {}), ("none.json", {**config, "qualificationFile": None}, {}),
        ("models.json", config, {"eval_profile": "eval.economist"}),
        ("models.json", config, {"clock": lambda: NOW + datetime.timedelta(days=365)}),
    ):
        with pytest.raises(ModelProviderError) as error:
            read_private_config(private(tmp_path, name, value), **{**options, **extra})
        assert error.value.code == "model_unqualified"
    unchecked = read_private_config(str(tmp_path / "changed.json"), require_qualification=False)
    assert unchecked.agent["model"] == "fixture-model-002", "only the qualification run itself loads an unproven model"


def test_the_command_line_checks_a_model_then_records_its_qualification(tmp_path, monkeypatch, capsys):
    config = configuration()
    key = tmp_path / "agent-key"
    key.write_text("fixture-credential-value\n")
    key.chmod(0o600)
    config["agent"]["credentialRef"] = f"file:{key}"
    models = private(tmp_path, "models.json", config)
    real = httpx.AsyncClient

    async def respond(request):
        return httpx.Response(200, json=behaves(json.loads(request.content)))

    monkeypatch.setattr(httpx, "AsyncClient", lambda **options: real(**{**options, "transport": httpx.MockTransport(respond)}))
    report, record = tmp_path / "report.json", tmp_path / "qualification.json"
    assert main(["check", "--models", models, "--output", str(report), "--repeats", "1"]) == 0
    assert report.stat().st_mode & 0o077 == 0
    evidence = private(tmp_path, "decision.json", decision(config["agent"], expiresAt="2099-01-01T00:00:00Z"))
    assert main(["record", "--models", models, "--conformance", str(report), "--decision", evidence, "--output", str(record)]) == 0
    config["qualificationFile"] = str(record)
    assert read_private_config(private(tmp_path, "models.json", config), eval_profile="eval.geologist").agent
    assert main(["check", "--models", models, "--output", str(report)]) == 1, "evidence is never overwritten"
    assert "fixture-credential-value" not in capsys.readouterr().out
