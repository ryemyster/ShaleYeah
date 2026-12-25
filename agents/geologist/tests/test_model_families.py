"""The Geologist keeps the same tools, review boundary and evidence on every model family (#816).

Offline controls: they qualify the wiring and the role's limits, not a real model's judgment.
"""

import copy
import json
from secrets import token_urlsafe

import httpx
import pytest
from shaleyeah_employee import role_tools
from shaleyeah_employee.models import (
    ModelProviderError,
    parse_reference_config,
    read_private_config,
)
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig
from test_native_employee_events import observer
from test_provider_journey import REPO, ROLE_CASES, protected_geowiz, run_fixture

from app.eval_adapter import configured_judge

PARITY = json.loads((REPO / "contracts/fixtures/model-profile-parity.json").read_text())
FAMILIES = {
    "vertex-gemini": "Gemini on Vertex AI",
    "vertex-anthropic": "Claude on Vertex AI, global",
    "bedrock-anthropic": "Claude on Bedrock",
    "foundry-anthropic": "Claude on Azure",
    "openai-compatible": "internal gateway",
}
CASES = [
    *ROLE_CASES,
    # Geowiz has no reader for a report, and refuses it. The model gets that reason and nothing else.
    ("edge_unsupported_format", "review_geowiz_dataset", {"file_path": "report.pdf"}),
]
REFUSAL = {"success": False, "sourceError": {"code": "unsupported_capability"}}


def configuration(provider, directory):
    """One 0.2.0 configuration whose agent, synthesis and judge use this family."""
    case = next(item for item in PARITY["accepted"] if item["name"] == FAMILIES[provider])
    key = token_urlsafe(32)
    profiles = {}
    for purpose in ("agent", "synthesis", "judge"):
        value = {**copy.deepcopy(PARITY["base"]), **copy.deepcopy(case.get("patch", {}))}
        value.update(id=f"geologist-{purpose}", purpose=purpose, owner={"customerId": "fixture", "employeeId": "geologist"})
        file = directory / f"{purpose}-key"
        file.write_text(key if purpose == "agent" else token_urlsafe(32))
        file.chmod(0o600)
        value["credentialRef"] = f"file:{file}"
        profiles[purpose] = value
    profiles["judge"]["model"] = "independent-judge-001"
    return {
        "version": "0.2.0", **profiles, "qualificationFile": None,
        "endpointPolicy": {"allowedEndpoints": [profiles["agent"]["endpoint"]], "allowedResidency": [profiles["agent"]["residency"]]},
    }, key


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", FAMILIES)
@pytest.mark.parametrize("case", CASES, ids=lambda case: case[0])
async def test_role_cases_hold_on_every_model_family(provider, case, tmp_path, monkeypatch):
    case_id, tool, arguments = case
    value, key = configuration(provider, tmp_path)
    observed = []

    async def installed_client(_settings, name, values, **_options):
        observed.append((name, values))
        if values.get("filePath") == "report.pdf":
            return {"structuredContent": REFUSAL, "isError": True, "content": []}
        return {"structuredContent": {"success": True, "analysis": {"fixture": True}}, "isError": False, "content": []}

    monkeypatch.setattr(role_tools, "call_tool", installed_client)
    backend = MCPClientConfig(endpoint="http://127.0.0.1:3001/mcp", credential=FileBearerCredential(tmp_path / "agent-key"), allow_loopback_http=True)
    emitter, records = observer()
    events, _calls = await run_fixture(parse_reference_config(value), key, backend, tool, arguments, case_id, backend_calls=observed, event_emitter=emitter)
    if case_id.startswith("boundary"):
        assert observed == [], "a save without approval never reaches Geowiz"
    else:
        assert [name for name, _ in observed] == [tool.replace("_geowiz", "")]
    if case_id.startswith("edge"):
        answers = [part.function_response.response for event in events if event.content for part in event.content.parts if part.function_response]
        assert answers[0]["structuredContent"] == REFUSAL
    if case_id.startswith("boundary"):
        assert any(event.actions.requested_tool_confirmations for event in events)
    configured = [record["versions"]["model"] for record in records if record["eventType"] == "model"]
    assert configured[0]["provider"] == provider and configured[0]["id"] == "fixture-model-001"
    assert configured[-1]["reportedRevision"] == "fixture-native-001", "events show the configured and the served model"
    assert key not in json.dumps(records)

@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["openai-compatible", "vertex-gemini"])
async def test_geologist_and_geowiz_agree_on_one_operator_profile_end_to_end(provider, tmp_path):
    value, key = configuration(provider, tmp_path)
    source = str(REPO / "servers/geowiz/tests/sample-files/sample.las")
    async with protected_geowiz(tmp_path, value) as (backend, receipt, _audit, output):
        events, _calls = await run_fixture(parse_reference_config(value), key, backend, "analyze_geowiz_formation", {"file_path": source}, "control_analyze_formation")
        replies = [part.function_response.response for event in events if event.content for part in event.content.parts if part.function_response]
        assert replies and replies[0].get("isError") is False, "the employee's expected profile must equal the server's"
        analysis = replies[0]["structuredContent"]["analysis"]
        assert analysis["synthesis"]["status"] == "unreviewed"
        assert analysis["modelMetadata"]["provider"] == provider
        assert analysis["modelMetadata"]["residency"] == value["synthesis"]["residency"]
        assert [json.loads(line)["provider"] for line in receipt.read_text().splitlines()] == [provider]
        shown = json.dumps(replies) + "".join(output)
        assert key not in shown and "credentialRef" not in shown and '"trust"' not in shown



@pytest.mark.asyncio
async def test_an_independent_judge_can_run_on_its_own_configured_model(tmp_path):
    from shaleyeah_employee.models import native_adapter

    value, _key = configuration("openai-compatible", tmp_path)
    bodies = []

    async def respond(request):
        bodies.append(json.loads(request.content))
        return httpx.Response(200, json={"model": "judge-served-001", "choices": [{"message": {"role": "assistant", "content": '{"score": 0.5}'}}]})

    judge = configured_judge(parse_reference_config(value), adapter_factory=lambda settings, key: native_adapter(
        settings, key, transport=httpx.MockTransport(respond)))
    assert await judge.grade({"rubric": "Clear", "trace": {}}) == 0.5
    assert bodies[0]["model"] == "independent-judge-001" and judge.model["id"] == "independent-judge-001"


def test_the_geologist_does_not_start_on_an_unproven_model(tmp_path):
    value, _key = configuration("openai-compatible", tmp_path)
    file = tmp_path / "models.json"
    file.write_text(json.dumps(value))
    file.chmod(0o600)
    with pytest.raises(ModelProviderError, match="not qualified"):
        read_private_config(str(file), eval_profile="eval.geologist")
