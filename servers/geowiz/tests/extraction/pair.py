"""Installed units with explicit offline native providers; never professional qualification."""

import asyncio
import copy
import hashlib
import importlib.resources
import json
import os
import re
import shutil
import socket
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory

import httpx
import httpx2
from app.context_runtime import GeologistRuntime
from app.geowiz_mcp import assess_geowiz_quality, bind_backend
from app.model_provider import native_adapter, parse_reference_config
from app.review_supervision import ReviewSupervisor
from app.working_context import ContextCatalog
from google.adk.models.llm_request import LlmRequest
from shaleyeah_contracts import ContractValidationError
from shaleyeah_employee.memory import load_employee_memory
from shaleyeah_employee.scorecards import ScorecardStore
from shaleyeah_evaluations.production import gate, scorecards
from shaleyeah_mcp import (
    FileBearerCredential,
    MCPClientConfig,
    MCPClientError,
    call_tool,
)

ROOT = Path(sys.argv[1]).resolve()
CHECKS = ROOT / "tool/checks"
INSTALLED = ROOT / "tool/node_modules/@shaleyeah/server-geowiz"


def owned(file, value):
    file.write_text(json.dumps(value) if not isinstance(value, str) else value)
    file.chmod(0o600)
    return str(file)


async def command(*arguments, expected=0, env=None):
    process = await asyncio.create_subprocess_exec(
        *map(str, arguments),
        env=env,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    output, _ = await asyncio.wait_for(process.communicate(), timeout=45)
    assert process.returncode == expected, output.decode(errors="replace")
    return output.decode()


def profile(provider, purpose, scope, credential):
    return {
        "version": "0.1.0",
        "id": f"geologist-{purpose}",
        "revision": "fixture-r1",
        "purpose": purpose,
        "owner": {key: scope[key] for key in ("customerId", "employeeId")},
        "provider": provider,
        "model": "gemini-fixture-001" if provider == "gemini" else "claude-fixture-001",
        "modelRevision": "fixture-001",
        "endpoint": "https://generativelanguage.googleapis.com"
        if provider == "gemini"
        else "https://api.anthropic.com",
        "credentialRef": "file:" + str(credential),
        "capabilities": {
            "toolUse": True,
            "structuredOutput": provider == "gemini" or purpose == "synthesis",
        },
        "limits": {
            "timeoutMs": 30000,
            "maxAttempts": 1,
            "maxOutputTokens": 512,
            "maxRequests": 4,
            "maxInputChars": 262144,
        },
    }


async def recalled_by_a_later_task(private, packet_file, open_task, usage_policy, scope):
    """The reviewer keeps an approved finding, and the employee's next task can use it."""
    owner = {key: scope[key] for key in ("customerId", "employeeId")}
    settings = {
        "version": "0.1.0",
        "owner": owner,
        "directory": str(private / "memory"),
        "auditFile": str(private / "memory/audit.jsonl"),
        "localReviewer": {"uid": os.getuid(), "subjectId": "human-fixture"},
        "reviewerIds": ["human-fixture"],
        "sources": [{"usagePolicy": usage_policy, "export": False}],
        "policy": {"id": "policy.employee-memory", "version": "r1"},
        "retention": {"policy": {"id": "policy.memory-retention", "version": "r1"}, "seconds": 3600},
        "maxEntries": 10,
        "maxRecalled": 4,
    }
    file = owned(private / "memory.json", settings)
    kept = json.loads(
        await command(
            sys.executable, "-I", "-m", "shaleyeah_employee.memory",
            "--settings", file, "remember", packet_file,
        )
    )
    memory = load_employee_memory(file, owner)
    catalog = await open_task({**scope, "taskId": "task-later"})
    try:
        catalog.use_memory(memory)
        await catalog.recall("Which depth did the earlier finding give?")
        request = LlmRequest(model="fixture", contents=[])

        async def count(prepared):
            return {"tokens": 1, "model": prepared.model}

        packet = await catalog.assemble(request, count)
        [found] = packet["manifest"]["sharedKnowledge"]
        assert found["artifact"]["id"] == kept["id"] and found["origin"]["taskId"] == scope["taskId"]
        assert found["evidence"][0]["usagePolicy"] == usage_policy
    finally:
        await catalog.close()
        memory.close()


def scored_by_version(private, reviews_file, observed):
    """The review system's export and the employee's own record meet by the exact context."""
    now = datetime.now(UTC)
    run = {
        "version": "0.1.0", "kind": "production-run", "id": "turn.fixture", **observed,
        "mode": "conversational", "status": "completed",
        "startedAt": now.isoformat(), "endedAt": now.isoformat(),
    }
    store = ScorecardStore(private / "scores", observed["scope"]["customerId"])
    store.record(outcomes=json.loads(reviews_file.read_text()), runs=[run])
    policy = {
        "version": "0.1.0", "kind": "scorecard-policy", "id": "policy.fixture", "revision": "r1",
        "windowDays": 1, "minDecisions": 5, "maxUnattributedShare": 0, "judgeShare": 0,
        "limits": {"approvalRate": {"bound": 0.8, "mayWorsenBy": None}},
    }
    later = now + timedelta(minutes=5)
    [card] = scorecards(store.records(), policy=policy, now=later)
    assert card["approvalRate"] == 1 and card["skills"] == ["formation-analysis@1.0.1"], card
    assert gate(store.records(), card, policy=policy, now=later)["status"] == "insufficient_evidence"
    store.close()


def autonomy_files(private, scope):
    """The owner's stop switch, and how Geowiz asks the scorecard gate."""
    stop = {"version": "0.1.0", "kind": "autonomy-stop", "stopAll": False, "stoppedEmployees": []}
    (private / "autonomy-scores").mkdir(mode=0o700, exist_ok=True)
    gate_policy = {
        "version": "0.1.0", "kind": "scorecard-policy", "id": "policy.fixture", "revision": "r1",
        "windowDays": 1, "minDecisions": 5, "maxUnattributedShare": 0, "judgeShare": 0,
        "limits": {"approvalRate": {"bound": 0.8, "mayWorsenBy": None}},
    }
    scorecards_file = {
        "version": "0.1.0",
        "pythonExecutable": sys.executable,
        "storeDirectory": str(private / "autonomy-scores"),
        "customerId": scope["customerId"],
        "runsFile": owned(private / "runs.jsonl", ""),
        "policyFile": owned(private / "scorecard-policy.json", gate_policy),
    }
    return {
        "ownerIds": ["human-fixture"],
        "stopFile": owned(private / "stop.json", stop),
        "scorecardConfigFile": owned(private / "scorecards.json", scorecards_file),
    }


async def saved_by_the_owners_policy(private, candidate, backend, head, qualification_dir, cli_env):
    """The owner lets a policy approve private findings. Every check runs in its real process."""
    review = INSTALLED / "examples/review.mjs"
    scope = candidate["work"]["scope"]

    async def set_policy(revision, scorecard):
        settings = {"version": "0.1.0", "kind": "autonomy-settings", "policies": [{
            "id": "routine",
            "revision": revision,
            "scope": {**{key: scope[key] for key in ("customerId", "employeeId")}, "assetId": None, "capability": None},
            "operation": "save_finding",
            "mode": "auto_approve",
            "conditions": {
                "qualification": "fixture", "maxEvidenceAgeSeconds": 315360000, "maxPerDay": 5,
                "limits": [{"field": "confidence", "minimum": 0, "maximum": 1}], "scorecard": scorecard,
            },
            "expiresAt": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
        }]}
        await command("node", review, "autonomy", owned(private / "policy.json", settings), env=cli_env)

    async def submit(revision, expected_head):
        changed = copy.deepcopy(candidate)
        changed["work"]["artifact"]["revision"] = revision
        receipt = await ReviewSupervisor(backend).prepare(changed, expected_head=expected_head)
        packet = private / f"packet-{revision}.json"
        await command("node", review, "inspect", receipt["reviewId"], packet, env=cli_env)
        await command(
            ROOT / "tool/.venv/bin/python", "-I", CHECKS / "qualification_fixture.py",
            packet, qualification_dir, CHECKS / "performance-profile.json",
        )
        return receipt, await ReviewSupervisor(backend).checkpoint(receipt["reviewId"])

    await set_policy("r1", {"id": "policy.fixture", "revision": "r1"})
    first, qualified = await submit("p1", head)
    assert first["waitsForPerson"] == ["qualification_blocked"], first
    assert qualified["waitsForPerson"] == ["scorecard_insufficient_evidence"], qualified

    await set_policy("r2", None)
    waiting = await ReviewSupervisor(backend).checkpoint(first["reviewId"])
    assert waiting["waitsForPerson"] == ["submitted_before_policy"], waiting
    _, approved = await submit("p2", first["packetDigest"])
    assert (approved["state"], approved["approver"]) == ("approved", "policy"), approved
    saved = await ReviewSupervisor(backend).resume(approved["reviewId"])
    assert saved["state"] == "completed" and saved["outcome"]["stored"] is True
    later = json.loads(await command("node", review, "later", env=cli_env))
    assert [item["reviewId"] for item in later] == [approved["reviewId"]]

    stop = {"version": "0.1.0", "kind": "autonomy-stop", "stopAll": True, "stoppedEmployees": []}
    owned(private / "stop.json", stop)
    _, stopped = await submit("p3", approved["packetDigest"])
    assert stopped["waitsForPerson"] == ["switched_off"], stopped


async def native_composition_probe(
    catalog,
    models,
    backend,
    agent_key,
    source_file,
    source_hash,
    *,
    external=False,
    quality_tool=False,
):
    """Run the installed native employee; only its provider response is injected."""
    calls = []
    purposes = []

    async def credential(owner, reference, purpose):
        purposes.append(purpose)
        assert purpose == "agent" and reference == "file:" + agent_key
        return Path(agent_key).read_text()

    async def respond(request):
        body = json.loads(request.content)
        if "countTokens" in str(request.url):
            return httpx.Response(200, json={"totalTokens": 400})
        calls.append(body)
        assert source_hash in json.dumps(body), (
            "Native task must carry the permitted source commitment"
        )
        if (external or quality_tool) and len(calls) == 1:
            part = {
                "functionCall": {
                    "name": "assess_geowiz_quality",
                    "args": {"file_path": str(source_file)},
                }
            }
        else:
            if external or quality_tool:
                responses = [
                    part["functionResponse"]["response"]
                    for content in body.get("contents", [])
                    for part in content.get("parts", [])
                    if "functionResponse" in part
                ]
                assert any(
                    value.get("isError") is False
                    and value.get("structuredContent", {}).get("success") is True
                    for value in responses
                ), "Native employee must consume successful structured tool work"
            if external:
                assert "compatible-external-mcp" in json.dumps(body), (
                    "Native employee must consume the external tool result"
                )
            part = {
                "text": "Permitted literal source commitment "
                + source_hash
                + "; interpretation and storage require human review"
            }
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"role": "model", "parts": [part]}, "finishReason": "STOP"}
                ],
                "modelVersion": "fixture-native-001",
            },
        )

    runtime = await GeologistRuntime.open(
        catalog,
        parse_reference_config(models),
        backend_config=backend,
        resolve_credential=credential,
        adapter_factory=lambda settings, secret: native_adapter(
            settings, secret, transport=httpx.MockTransport(respond)
        ),
    )
    try:
        result = await runtime.run(
            "Inspect only the explicitly permitted source observations; preserve human review and surface unavailable tools"
        )
        assert result["status"] == "ready", result.get("code")
        assert len(calls) == (2 if external or quality_tool else 1) and set(purposes) == {"agent"}
        return {
            "status": "passed",
            "modelCalls": len(calls),
            "sourceSha256": source_hash,
            "review": "required",
            "mcpTransportMocked": False,
        }
    finally:
        await runtime.close()


async def main():
    assert Path(sys.modules["app"].__file__).resolve().is_relative_to(ROOT / "employee/.venv")
    assets = importlib.resources.files("app").joinpath("reference")
    assert (
        json.loads(assets.joinpath("performance_profile.json").read_text())["roleId"] == "geologist"
    )
    with TemporaryDirectory(prefix="shale-installed-pair-") as directory:
        server_starts = 0
        wire_probe_successes = 0
        private = Path(directory).resolve()
        catalog_file = private / "generic-catalog.json"
        source_file = private / "sample.las"
        shutil.copyfile(CHECKS / "sample.las", source_file)
        source_config = json.loads((CHECKS / "connector-records.json").read_text())["configuration"]
        scope = source_config["scope"]
        scope["employeeId"] = "geologist"
        requester = {
            "subjectId": "employee-run",
            "customerId": scope["customerId"],
            "employeeId": scope["employeeId"],
            "scopes": [
                "mcp:connect",
                "source:read",
                "geowiz:review",
                "geowiz:save",
                "geowiz:analyze",
            ],
        }
        source_config["manifest"]["owner"] = {
            key: scope[key] for key in ("customerId", "employeeId")
        }
        source_config["workspaceRoot"] = str(private)
        source_config["sources"][0]["locator"] = source_file.name
        source_config["sources"][0]["evidence"]["hash"]["value"] = hashlib.sha256(
            source_file.read_bytes()
        ).hexdigest()
        source_config["sources"][0]["evidence"]["asOf"] = (
            datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        )
        # The shared fixture allows one second for a fetch and its three flushed audit records.
        source_config["manifest"]["limits"]["timeoutMs"] = 30000
        expiry = (
            (datetime.now(UTC) + timedelta(hours=1))
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z")
        )
        source_config["grant"].update(
            subjectId=requester["subjectId"], scope=scope, expiresAt=expiry
        )
        sources_path = owned(private / "sources.json", source_config)
        credential = owned(private / "access-token", token_urlsafe(32))
        external_credential = owned(private / "external-access-token", token_urlsafe(32))
        agent_key = owned(private / "agent-key", token_urlsafe(32))
        synthesis_key = owned(private / "synthesis-key", token_urlsafe(32))
        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            external_port = reserve.getsockname()[1]
        external_settings = owned(
            private / "external.json",
            {
                "port": external_port,
                "tokenFile": external_credential,
                "sourceFile": str(source_file),
                "current": True,
            },
        )
        external = await asyncio.create_subprocess_exec(
            str(ROOT / "external-employee/.venv/bin/python"),
            "-I",
            str(CHECKS / "external-mcp.py"),
            external_settings,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            external_backend = MCPClientConfig(
                endpoint=f"http://127.0.0.1:{external_port}/mcp",
                credential=FileBearerCredential(external_credential),
                allow_loopback_http=True,
            )
            for attempt in range(40):
                try:
                    response = await bind_backend(assess_geowiz_quality, external_backend, None)(
                        str(source_file)
                    )
                    break
                except MCPClientError:
                    if attempt == 39 or external.returncode is not None:
                        raise
                    await asyncio.sleep(0.1)
            payload = response["structuredContent"] or json.loads(response["content"][0]["text"])
            assert (
                not response["isError"]
                and payload["analysis"]["fixture"] == "compatible-external-mcp"
            )
        finally:
            external.terminate()
            await asyncio.wait_for(external.wait(), timeout=10)
        context_policy = {
            "version": "0.1.0",
            "contextPolicy": {"id": "policy.context.geologist", "version": "r1"},
            "budget": {"maxItems": 16, "maxBytes": 65536, "maxTokens": 16000},
            "reservedTokens": 1024,
            "maxCountCalls": 20,
            "maxRecords": 100,
            "maxRecordBytes": 65536,
            "maxSourceAgeSeconds": 86400,
            "retention": {"policy": {"id": "policy.retention", "version": "r1"}, "seconds": 1800},
            "ranking": {"id": "lexical", "version": "1"},
        }
        for provider in ("gemini", "anthropic"):
            print("Installed provider control: " + provider, flush=True)
            models = {
                "version": "0.1.0",
                "agent": profile(provider, "agent", scope, agent_key),
                "synthesis": profile(provider, "synthesis", scope, synthesis_key),
                "judge": None,
            }
            model_file = owned(private / "models.json", models)
            # Reviewer settings are separate operator inputs, never employee tools.
            records = json.loads((CHECKS / "employee-records.json").read_text())
            task = {**records["task"], "scope": scope}
            review_file = private / "review.json"
            qualification_dir = private / "qualification"
            qualification_dir.mkdir(mode=0o700, exist_ok=True)
            qualification_file = owned(
                private / "qualification.json",
                {
                    "schemaVersion": "0.1.0",
                    "pythonExecutable": str(ROOT / "tool/.venv/bin/python"),
                    "evidenceDirectory": str(qualification_dir),
                    "policyFile": str(qualification_dir / "policy.json"),
                    "codeRevision": os.environ.get("QUALIFICATION_CODE_REVISION", "a" * 40),
                    "caseId": "control",
                },
            )
            http_file = owned(
                private / "http.json",
                {
                    "bindHost": "127.0.0.1",
                    "allowedHosts": ["127.0.0.1"],
                    "allowedOrigins": [],
                    "principal": requester,
                    "policy": {
                        "id": "isolated.reference",
                        "version": "r1",
                        "connectionScopes": ["mcp:connect"],
                        "toolScopes": {
                            name: ["geowiz:analyze"]
                            for name in (
                                "assess_quality",
                                "analyze_formation",
                                "get_model_profile",
                                "fetch_source",
                                "get_source_status",
                                "prepare_review",
                                "get_review_status",
                                "save_finding",
                            )
                        },
                        "resourceScopes": {},
                    },
                    "accessTokenFile": credential,
                    "auditFile": str(private / "access-audit.jsonl"),
                    "sourceConfigFile": sources_path,
                    "modelConfigFile": model_file,
                    "dataPath": str(private / "tools"),
                },
            )

            async def start_server(http_file=http_file):
                nonlocal server_starts
                process = await asyncio.create_subprocess_exec(
                    "node",
                    "--import",
                    str(CHECKS / "provider-fetch.mjs"),
                    str(INSTALLED / "examples/local-http.mjs"),
                    env={
                        "PATH": os.environ["PATH"],
                        "PORT": "0",
                        "GEOWIZ_HTTP_CONFIG_FILE": http_file,
                        "GEOWIZ_PROVIDER_FIXTURE_RECEIPT_FILE": str(private / "receipts.jsonl"),
                    },
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.STDOUT,
                )
                startup = []
                while line := await asyncio.wait_for(process.stdout.readline(), timeout=15):
                    startup.append(line.decode(errors="replace"))
                    match = re.search(rb"HTTP transport listening on port (\d+)", line)
                    if match:
                        server_starts += 1
                        return process, int(match.group(1))
                diagnosis = await command("node", CHECKS / "diagnostic-config.mjs", http_file)
                raise AssertionError(
                    "Installed tool did not start: " + "".join(startup)[-8000:] + diagnosis
                )

            async def stop_server(process):
                process.terminate()
                await asyncio.wait_for(process.wait(), timeout=10)

            process, port = await start_server()
            backend = MCPClientConfig(
                endpoint=f"http://127.0.0.1:{port}/mcp",
                credential=FileBearerCredential(credential),
                allow_loopback_http=True,
            )
            try:
                source_id = source_config["sources"][0]["evidence"]["id"]
                backend_ref = [backend]

                async def fetched(backend_ref=backend_ref, source_id=source_id):
                    result = await call_tool(
                        backend_ref[0], "fetch_source", {"sourceId": source_id}
                    )
                    assert not result.get("isError"), result
                    return result["structuredContent"]["analysis"]

                source = await fetched()
                task["inputs"] = [source["artifact"]]
                policy = {
                    "version": "0.1.0",
                    "id": "review.geologist",
                    "revision": "r1",
                    "task": task,
                    "requester": requester,
                    "reviewerIds": ["human-fixture"],
                    "operation": "save_finding",
                    "destination": "private-reviewed-findings",
                    "expiresAt": expiry,
                    "grantTtlSeconds": 600,
                    "maxPacketBytes": 2_000_000,
                    "maxRecords": 20,
                    "requiredGates": ["no-blockers", "evidence-present", "eval-present"],
                    "allowedUsagePolicies": [source["evidence"]["usagePolicy"]],
                    "contextPolicy": context_policy["contextPolicy"],
                    "retentionPolicy": context_policy["retention"]["policy"],
                    "revoked": False,
                }
                owned(
                    review_file,
                    {
                        "directory": str(private / "review-state"),
                        "sourceConfigFile": sources_path,
                        "sourceAuditFile": str(private / "source-audit.jsonl"),
                        "policy": policy,
                        "qualificationConfigFile": qualification_file,
                        "localReviewer": {"uid": os.getuid(), "subjectId": "human-fixture"},
                        "sensitiveFiles": [credential, agent_key, synthesis_key],
                        "autonomy": autonomy_files(private, scope),
                    },
                )
                http_config = json.loads(Path(http_file).read_text())
                http_config["reviewConfigFile"] = str(review_file)
                owned(Path(http_file), http_config)
                await stop_server(process)
                process, port = await start_server()
                backend = MCPClientConfig(
                    endpoint=f"http://127.0.0.1:{port}/mcp",
                    credential=FileBearerCredential(credential),
                    allow_loopback_http=True,
                )
                backend_ref[0] = backend
                probe = owned(
                    private / "generic.json",
                    {
                        "tokenFile": credential,
                        "sourceFile": str(source_file),
                        "outputCatalogFile": str(catalog_file),
                    },
                )
                await command("node", CHECKS / "generic-client.mjs", probe, backend.endpoint)
                if provider == "gemini":
                    wire_probe_successes = sum(
                        json.loads(line).get("decision") == "allow"
                        for line in (private / "access-audit.jsonl").read_text().splitlines()
                    )

                async def grant(principal, expected_scope, operation):
                    assert expected_scope == scope
                    return {
                        "subjectId": requester["subjectId"],
                        "scope": scope,
                        "policy": context_policy["contextPolicy"],
                        "operations": ["read", "write", "assemble", "export", "delete", "restore"],
                        "revoked": False,
                        "expiresAt": expiry,
                    }

                async def source_authority(
                    evidence, principal, expected_scope, operation, fetched=fetched
                ):
                    current = await fetched()
                    return {
                        "subjectId": requester["subjectId"],
                        "scope": scope,
                        "allowed": True,
                        "operations": ["read"],
                        "evidence": current["evidence"],
                        "retentionExpiresAt": expiry,
                    }

                async def open_context(
                    provider=provider, grant=grant, source_authority=source_authority
                ):
                    return await ContextCatalog.open(
                        private / f"context-{provider}",
                        scope,
                        {key: requester[key] for key in ("subjectId", "customerId", "employeeId")},
                        context_policy,
                        grant_provider=grant,
                        source_authority=source_authority,
                    )

                catalog = await open_context()
                try:
                    await catalog.put_task({**task, "contractVersion": "999.0.0"})
                except ContractValidationError as error:
                    assert error.code == "unsupported_version"
                else:
                    raise AssertionError("Installed employee accepted an unsupported contract")
                await catalog.put_task(task)
                await catalog.put_source(source)
                package = httpx if provider == "gemini" else httpx2
                calls = []

                async def respond(request, provider=provider, package=package, calls=calls):
                    body = json.loads(request.content)
                    assert (
                        request.headers["x-goog-api-key" if provider == "gemini" else "x-api-key"]
                        == Path(agent_key).read_text()
                    )
                    if "countTokens" in str(request.url) or "count_tokens" in str(request.url):
                        return package.Response(
                            200,
                            json={"totalTokens": 400}
                            if provider == "gemini"
                            else {"input_tokens": 400},
                        )
                    calls.append(body)
                    args = {"file_path": str(source_file)}
                    skill = {"skill_name": "formation-analysis"}
                    if provider == "gemini":
                        steps = {
                            1: {"functionCall": {"name": "load_skill", "args": skill}},
                            2: {"functionCall": {"name": "analyze_geowiz_formation", "args": args}},
                        }
                        part = steps.get(
                            len(calls),
                            {"text": "Offline source-backed draft; human review required"},
                        )
                        payload = {
                            "candidates": [
                                {
                                    "content": {"role": "model", "parts": [part]},
                                    "finishReason": "STOP",
                                }
                            ],
                            "modelVersion": "fixture-native-001",
                        }
                    else:
                        tool = {
                            1: ("load_skill", skill),
                            2: ("analyze_geowiz_formation", args),
                        }.get(len(calls))
                        part = (
                            {
                                "type": "tool_use",
                                "id": f"fixture-call-{len(calls)}",
                                "name": tool[0],
                                "input": tool[1],
                            }
                            if tool
                            else {
                                "type": "text",
                                "text": "Offline source-backed draft; human review required",
                            }
                        )
                        payload = {
                            "id": "fixture",
                            "type": "message",
                            "role": "assistant",
                            "model": "fixture-native-001",
                            "content": [part],
                            "stop_reason": "tool_use" if tool else "end_turn",
                            "usage": {"input_tokens": 400, "output_tokens": 16},
                        }
                    return package.Response(200, json=payload)

                runtime = await GeologistRuntime.open(
                    catalog,
                    parse_reference_config(models),
                    backend_config=backend,
                    adapter_factory=lambda settings, secret, package=package, respond=respond: (
                        native_adapter(settings, secret, transport=package.MockTransport(respond))
                    ),
                )
                result = await runtime.run(
                    "Inspect the authorized LAS and defer interpretation/save to review"
                )
                assert result["status"] == "ready" and len(calls) == 3, result
                manifest = result["context"]["manifest"]
                observed = runtime.observed()
                # The review below accepts a draft that was made with a skill, and lists the skill.
                assert [ref["id"] for ref in manifest["workingArtifactRefs"]] == [
                    "skill.formation-analysis"
                ]
                await runtime.close()
                analysis = (
                    await call_tool(backend, "analyze_formation", {"filePath": str(source_file)})
                )["structuredContent"]["analysis"]
                work = {
                    **records["work"],
                    "scope": scope,
                    "taskRevision": task["revision"],
                    "artifact": {
                        "id": f"product.{provider}",
                        "revision": "r1",
                        "uri": f"urn:example:product:{provider}:1",
                    },
                    "inputs": task["inputs"],
                    "evidence": [source["evidence"]],
                    "blockers": [],
                    "findings": [
                        {
                            "id": "finding.depth",
                            "basis": "measured",
                            "value": analysis["inputReview"]["input"]["index"]["start"],
                            "unit": analysis["inputReview"]["input"]["index"]["unit"],
                            "evidenceIds": [source_id],
                            "assumptionIds": [],
                        }
                    ],
                    "review": {"status": "unreviewed", "decisionRefs": []},
                }
                candidate = {
                    "work": work,
                    "context": manifest,
                    "evaluations": [
                        {
                            "id": "eval.fixture",
                            "revision": "r1",
                            "result": "reported",
                            "failures": ["Live/domain quality is not qualified"],
                        }
                    ],
                    "finding": {
                        "findingType": "formation",
                        "title": "Source-backed LAS",
                        "summary": "Literal measurements; interpretation unreviewed",
                        "confidence": 0,
                        "dataSource": source_id,
                    },
                }

                async def checked_client(settings, name, arguments):
                    response = await call_tool(settings, name, arguments)
                    assert not response.get("isError"), json.dumps(response)
                    return response

                supervisor = ReviewSupervisor(backend, client=checked_client)
                current = await call_tool(backend, "get_review_status", {})
                expected_head = (
                    None
                    if current.get("isError")
                    else current["structuredContent"]["analysis"]["packetDigest"]
                )
                pending = await supervisor.prepare(candidate, expected_head=expected_head)
                assert (await supervisor.resume(pending["reviewId"]))["state"] == "awaiting-review"
                catalog = await open_context()
                await catalog.put_work(work)
                parked = await catalog.checkpoint(
                    work_refs=[work["artifact"]],
                    pending_review_refs=[
                        {"id": pending["reviewId"], "revision": pending["packetDigest"]}
                    ],
                    questions=["Awaiting exact operator review"],
                    conflicts=[],
                )
                await catalog.close()
                reason = owned(
                    private / "reason.txt",
                    "Fixture operator inspected inputs and limitations; not professional acceptance",
                )
                cli_env = {
                    "PATH": os.environ["PATH"],
                    "GEOWIZ_REVIEW_CONFIG_FILE": str(review_file),
                }
                packet_file = private / f"packet-{provider}.json"
                await command(
                    "node",
                    INSTALLED / "examples/review.mjs",
                    "inspect",
                    pending["reviewId"],
                    packet_file,
                    env=cli_env,
                )
                await command(
                    "node",
                    INSTALLED / "examples/review.mjs",
                    "decide",
                    pending["reviewId"],
                    pending["packetDigest"],
                    "approve",
                    reason,
                    env=cli_env,
                    expected=1,
                )
                await command(
                    ROOT / "tool/.venv/bin/python",
                    "-I",
                    CHECKS / "qualification_fixture.py",
                    packet_file,
                    qualification_dir,
                    CHECKS / "performance-profile.json",
                )
                await command(
                    "node",
                    INSTALLED / "examples/review.mjs",
                    "decide",
                    pending["reviewId"],
                    pending["packetDigest"],
                    "approve",
                    reason,
                    env=cli_env,
                )
                # Both native catalog/session and tool review stores survive independent process restarts.
                await stop_server(process)
                process, port = await start_server()
                backend = MCPClientConfig(
                    endpoint=f"http://127.0.0.1:{port}/mcp",
                    credential=FileBearerCredential(credential),
                    allow_loopback_http=True,
                )
                backend_ref[0] = backend
                catalog = await open_context()
                assert (await catalog.current_checkpoint())["pendingReviewRefs"] == parked[
                    "pendingReviewRefs"
                ]
                resumed_runtime = await GeologistRuntime.open(
                    catalog, parse_reference_config(models), backend_config=backend
                )
                restored = await resumed_runtime.sessions.get_session(
                    app_name=resumed_runtime.app_name,
                    user_id=resumed_runtime.user_id,
                    session_id=resumed_runtime.session_id,
                )
                assert len(restored.events) >= 2
                await resumed_runtime.close()
                completed = await ReviewSupervisor(backend).resume(pending["reviewId"])
                assert completed["state"] == "completed"
                assert (await ReviewSupervisor(backend).resume(pending["reviewId"]))[
                    "outcome"
                ] == completed["outcome"]
                if provider == "anthropic":
                    await saved_by_the_owners_policy(
                        private, candidate, backend, pending["packetDigest"], qualification_dir, cli_env
                    )
                if provider == "gemini":
                    approved_file = private / "approved.json"
                    await command(
                        "node",
                        INSTALLED / "examples/review.mjs",
                        "inspect",
                        pending["reviewId"],
                        approved_file,
                        env=cli_env,
                    )

                    async def open_task(later):
                        async def allow(principal, wanted, operation):
                            return {**await grant(principal, scope, operation), "scope": wanted}

                        async def rights(evidence, principal, wanted, operation):
                            current = await source_authority(evidence, principal, scope, operation)
                            return {**current, "scope": wanted}

                        opened = await ContextCatalog.open(
                            private / "context-later",
                            later,
                            {key: requester[key] for key in ("subjectId", "customerId", "employeeId")},
                            context_policy,
                            grant_provider=allow,
                            source_authority=rights,
                        )
                        await opened.put_task({**task, "scope": later, "id": later["taskId"], "inputs": []})
                        return opened

                    await recalled_by_a_later_task(
                        private, approved_file, open_task, source["evidence"]["usagePolicy"], scope
                    )
                    reviews_file = private / "reviews.json"
                    await command(
                        "node", INSTALLED / "examples/review.mjs", "outcomes", reviews_file, env=cli_env
                    )
                    scored_by_version(private, reviews_file, observed)
                    # A separate employee implementation uses the same protected
                    # tools and business/review records, with no ADK installation.
                    charter = copy.deepcopy(records["charter"])
                    charter["employeeId"] = scope["employeeId"]
                    charter["owner"]["customerId"] = scope["customerId"]
                    external_settings = {
                        "charter": charter,
                        "task": task,
                        "policy": {
                            "scope": scope,
                            "authority": {
                                "employeeId": scope["employeeId"],
                                "customerId": scope["customerId"],
                                "authorityPolicy": charter["authorityPolicy"],
                                "capabilities": charter["capabilities"],
                            },
                        },
                        "workTemplate": records["work"],
                        "contextTemplate": records["context"],
                        "taskStateFile": str(private / "external-task.json"),
                        "contextPolicy": context_policy["contextPolicy"],
                        "retentionPolicy": context_policy["retention"]["policy"],
                        "expiresAt": expiry,
                        "endpoint": backend.endpoint,
                        "tokenFile": credential,
                        "sourceId": source_id,
                        "sourceFile": str(source_file),
                        "expectedHead": pending["packetDigest"],
                        "productRef": {
                            "id": "product.external-geologist",
                            "revision": "r1",
                            "uri": "urn:example:external-geologist:r1",
                        },
                    }
                    external_input = owned(private / "external-employee.json", external_settings)
                    external_state = private / "external-state.json"
                    external_python = ROOT / "external-employee/.venv/bin/python"
                    await command(
                        external_python,
                        "-I",
                        CHECKS / "external_employee.py",
                        external_input,
                        external_state,
                    )
                    external_draft = json.loads(external_state.read_text())
                    assert external_draft["state"] == "awaiting-review"
                    assert external_draft["adkInstalled"] is False
                    assert external_draft["sourceSha256"] == source["evidence"]["hash"]["value"]
                    assert (
                        external_draft["work"]["findings"][0]["value"]
                        == work["findings"][0]["value"]
                    )
                    assert external_draft["work"]["review"]["status"] == "unreviewed"
                    external_settings.update(mode="resume", stateFile=str(external_state))
                    owned(Path(external_input), external_settings)
                    external_wait = private / "external-wait.json"
                    await command(
                        external_python,
                        "-I",
                        CHECKS / "external_employee.py",
                        external_input,
                        external_wait,
                    )
                    assert json.loads(external_wait.read_text())["state"] == "awaiting-review"
                    external_pending = external_draft["pending"]
                    external_packet = private / "external-packet.json"
                    await command(
                        "node",
                        INSTALLED / "examples/review.mjs",
                        "inspect",
                        external_pending["reviewId"],
                        external_packet,
                        env=cli_env,
                    )
                    await command(
                        ROOT / "tool/.venv/bin/python",
                        "-I",
                        CHECKS / "qualification_fixture.py",
                        external_packet,
                        qualification_dir,
                        CHECKS / "performance-profile.json",
                    )
                    await command(
                        "node",
                        INSTALLED / "examples/review.mjs",
                        "decide",
                        external_pending["reviewId"],
                        external_pending["packetDigest"],
                        "approve",
                        reason,
                        env=cli_env,
                    )
                    await stop_server(process)
                    process, port = await start_server()
                    backend = MCPClientConfig(
                        endpoint=f"http://127.0.0.1:{port}/mcp",
                        credential=FileBearerCredential(credential),
                        allow_loopback_http=True,
                    )
                    backend_ref[0] = backend
                    external_settings["endpoint"] = backend.endpoint
                    owned(Path(external_input), external_settings)
                    external_completed = private / "external-completed.json"
                    await command(
                        external_python,
                        "-I",
                        CHECKS / "external_employee.py",
                        external_input,
                        external_completed,
                    )
                    external_outcome = json.loads(external_completed.read_text())
                    assert (
                        external_outcome["state"] == "completed"
                        and external_outcome["outcome"]["stored"] is True
                    )
                    owned(
                        CHECKS / "external-employee-observation.json",
                        {
                            "status": "passed",
                            "composition": "C3",
                            "adkInstalled": False,
                            "sourceSha256": external_draft["sourceSha256"],
                            "work": external_draft["work"],
                            "pending": external_pending,
                            "outcome": external_outcome["outcome"],
                        },
                    )
                    with socket.socket() as reserve:
                        reserve.bind(("127.0.0.1", 0))
                        replacement_port = reserve.getsockname()[1]
                    own_quality_context = await ContextCatalog.open(
                        private / "own-quality-context",
                        scope,
                        {key: requester[key] for key in ("subjectId", "customerId", "employeeId")},
                        context_policy,
                        grant_provider=grant,
                        source_authority=source_authority,
                    )
                    await own_quality_context.put_task(task)
                    await own_quality_context.put_source(source)
                    own_quality = await native_composition_probe(
                        own_quality_context,
                        models,
                        backend,
                        agent_key,
                        source_file,
                        source["evidence"]["hash"]["value"],
                        quality_tool=True,
                    )
                    external_settings_file = str(private / "external.json")
                    owned(
                        Path(external_settings_file),
                        {
                            "port": replacement_port,
                            "tokenFile": external_credential,
                            "sourceFile": str(source_file),
                            "sourceArtifact": source,
                            "current": True,
                        },
                    )
                    replacement = await asyncio.create_subprocess_exec(
                        str(ROOT / "external-employee/.venv/bin/python"),
                        "-I",
                        str(CHECKS / "external-mcp.py"),
                        external_settings_file,
                        stdout=asyncio.subprocess.DEVNULL,
                        stderr=asyncio.subprocess.DEVNULL,
                    )
                    replacement_backend = MCPClientConfig(
                        endpoint=f"http://127.0.0.1:{replacement_port}/mcp",
                        credential=FileBearerCredential(external_credential),
                        allow_loopback_http=True,
                    )
                    try:
                        for attempt in range(40):
                            try:
                                await bind_backend(
                                    assess_geowiz_quality, replacement_backend, None
                                )(str(source_file))
                                break
                            except MCPClientError:
                                if attempt == 39 or replacement.returncode is not None:
                                    raise
                                await asyncio.sleep(0.1)
                        replacement_context = await ContextCatalog.open(
                            private / "replacement-context",
                            scope,
                            {
                                key: requester[key]
                                for key in ("subjectId", "customerId", "employeeId")
                            },
                            context_policy,
                            grant_provider=grant,
                            source_authority=source_authority,
                        )
                        await replacement_context.put_task(task)
                        await replacement_context.put_source(source)
                        replacement_observation = await native_composition_probe(
                            replacement_context,
                            models,
                            replacement_backend,
                            agent_key,
                            source_file,
                            source["evidence"]["hash"]["value"],
                            external=True,
                        )
                        assert (
                            replacement_observation["sourceSha256"] == own_quality["sourceSha256"]
                        )
                        try:
                            await call_tool(replacement_backend, "prepare_review", {})
                        except MCPClientError as failure:
                            assert failure.code == "missing_tool"
                        else:
                            raise AssertionError(
                                "An absent replacement review capability was invented"
                            )
                        owned(
                            CHECKS / "external-mcp-observation.json",
                            {
                                **replacement_observation,
                                "composition": "C2",
                                "missingCapability": "missing_tool",
                                "scope": "bounded read-only quality task; review remains unavailable",
                            },
                        )
                    finally:
                        replacement.terminate()
                        await asyncio.wait_for(replacement.wait(), timeout=10)

                    # Stop the paired service during C4. Source rights and bytes
                    # now come solely from the explicitly supplied local input.
                    await stop_server(process)

                    async def local_source(
                        evidence, principal, expected_scope, operation, source=source
                    ):
                        current = json.loads(Path(sources_path).read_text())
                        allowed = (
                            not current["grant"].get("revoked", False)
                            and hashlib.sha256(source_file.read_bytes()).hexdigest()
                            == evidence["hash"]["value"]
                        )
                        return {
                            "subjectId": requester["subjectId"],
                            "scope": scope,
                            "allowed": allowed,
                            "operations": ["read"],
                            "evidence": source["evidence"],
                            "retentionExpiresAt": expiry,
                        }

                    standalone = await ContextCatalog.open(
                        private / "standalone-context",
                        scope,
                        {key: requester[key] for key in ("subjectId", "customerId", "employeeId")},
                        context_policy,
                        grant_provider=grant,
                        source_authority=local_source,
                    )
                    await standalone.put_task(task)
                    await standalone.put_source(source)
                    await standalone.put_work(work)
                    standalone_observation = await native_composition_probe(
                        standalone,
                        models,
                        None,
                        agent_key,
                        source_file,
                        source["evidence"]["hash"]["value"],
                    )
                    try:
                        await assess_geowiz_quality(str(source_file))
                    except MCPClientError as failure:
                        assert failure.code == "authentication_required"
                    else:
                        raise AssertionError(
                            "Absent paired-MCP work cannot return invented findings"
                        )
                    owned(
                        CHECKS / "standalone-employee-observation.json",
                        {
                            **standalone_observation,
                            "composition": "C4",
                            "pairedServiceRunning": False,
                            "absentDependency": "authentication_required",
                        },
                    )
                    process, port = await start_server()
                    backend = MCPClientConfig(
                        endpoint=f"http://127.0.0.1:{port}/mcp",
                        credential=FileBearerCredential(credential),
                        allow_loopback_http=True,
                    )
                    backend_ref[0] = backend
                source_config["grant"]["revoked"] = True
                owned(Path(sources_path), source_config)
                try:
                    await call_tool(backend, "analyze_formation", {"filePath": str(source_file)})
                except MCPClientError:
                    pass
                else:
                    denied = await call_tool(
                        backend, "assess_quality", {"filePath": str(source_file), "dataType": "las"}
                    )
                    assert denied.get("isError")
                source_config["grant"]["revoked"] = False
                owned(Path(sources_path), source_config)
            finally:
                if process.returncode is None:
                    await stop_server(process)
        receipts = [
            json.loads(line) for line in (private / "receipts.jsonl").read_text().splitlines()
        ]
        assert {receipt["provider"] for receipt in receipts} == {"gemini", "anthropic"}
        if observation := os.environ.get("GEOLOGIST_TEST_HTTP_OBSERVATION"):
            owned(
                Path(observation),
                {
                    "unit": "geologist",
                    "status": "passed",
                    "serverStarts": server_starts,
                    "wireAdditionalSuccesses": sum(
                        json.loads(line).get("decision") == "allow"
                        for line in (private / "access-audit.jsonl").read_text().splitlines()
                    )
                    - wire_probe_successes,
                    "transport": {"mode": "http", "protocol": "2026-07-28", "mocked": False},
                    "providers": ["gemini", "anthropic"],
                    "catalog": json.loads(catalog_file.read_text()),
                    "callerInputUtilities": [],
                    "controls": [
                        {"id": control, "status": "passed"}
                        for control in (
                            "authenticated-discovery",
                            "anonymous-denied",
                            "native-work",
                            "exact-review",
                            "restart-resume",
                            "source-revocation",
                        )
                    ],
                },
            )
        print(
            "Installed pair/source/context/native-provider/review/qualification/restart controls pass"
        )


if __name__ == "__main__":
    asyncio.run(main())
