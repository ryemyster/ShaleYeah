"""The real employee against the actual protected QA server. Only the answers of the model are scripted.

Usage: context-step.py SETTINGS_FILE OUTPUT_FILE QA_ENDPOINT. `mode` in the settings says which part of the task's life
this process plays: the work itself, a restart, the continuation after an approval, or a withdrawn source.
"""

import asyncio
import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from shaleyeah_employee.context import ContextCatalog
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_evaluations import EvaluationContext, TrustedEvalPolicy, load_profile
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig, call_tool
from shaleyeah_mcp.events import EventEmitter, create_jsonl_sink

from app.context_runtime import QualityAssuranceRuntime
from app.evaluation import grade_case, observe_qa, parse_response
from app.review_supervision import ReviewSupervisor

STARTED = time.monotonic()
EVALS = Path(__file__).parents[1] / "eval"
DEFERRED = {"deferred": "Pending exact human data review"}


def phase(name, provider=None, **counts):
    """Emit fixed phase names and counts, never inputs, paths or credential values."""
    elapsed = round((time.monotonic() - STARTED) * 1000)
    record = {"phase": name, "provider": provider, "runtimeElapsedMs": elapsed, **counts}
    print("QA_NATIVE_PHASE " + json.dumps(record), file=sys.stderr, flush=True)


def _accepted(value):
    """The analysis of a successful tool call, or nothing."""
    if type(value) is not dict or value.get("isError") is True:
        return None
    payload = value.get("structuredContent")
    if type(payload) is not dict or payload.get("success") is not True:
        return None
    return payload["analysis"] if type(payload.get("analysis")) is dict else None


def _parsed(text):
    try:
        return json.loads(text)
    except (TypeError, ValueError):
        return None


def _result_texts(message):
    parts = message.get("content")
    results = [
        part
        for part in (parts if type(parts) is list else [])
        if type(part) is dict and part.get("type") == "tool_result"
    ]
    for result in results:
        content = result.get("content")
        blocks = [{"text": content}] if type(content) is str else content or []
        yield from (block.get("text") for block in blocks if type(block) is dict)


def tool_analyses(body):
    """What the tools returned, read at the provider's own boundaries and never from JSON inside a retrieved text."""
    replies = [
        part["functionResponse"].get("response")
        for content in body.get("contents", [])
        for part in content.get("parts", [])
        if type(part.get("functionResponse")) is dict
    ]
    texts = [text for message in body.get("messages", []) for text in _result_texts(message)]
    found = [_accepted(value) for value in [*replies, *map(_parsed, texts)]]
    return [analysis for analysis in found if analysis is not None]


def actual_packet(analyses):
    for item in reversed(analyses):
        if type(item.get("work")) is dict and type(item.get("disposition")) is dict:
            return {key: item[key] for key in ("work", "disposition")}
    raise ValueError("draft_result_required")


class ReturningModel(ScriptedModel):
    """Calls the tools of the script, and then returns exactly what the server drafted. Nothing expected is written here."""

    def __init__(self, provider, script):
        super().__init__(provider, script)
        self.seen, self.counted = [], 0

    def _answer(self, url, headers, body):
        self.seen.extend(tool_analyses(body))
        if "count" in url.lower():
            self.counted += 1
        elif len(self.requests) == len(self.script):
            self.script.append(json.dumps(actual_packet(self.seen)))
        return super()._answer(url, headers, body)


def written_disposition():
    """What a model writes: an action, a reason and who repairs. The result comes from the server."""
    return {
        "action": "accept_exception",
        "reason": "The producing owner confirmed that the file is in feet",
        "repair_owner": "data-owner",
    }


def write_output(file, value):
    phase("output-write")
    descriptor = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        json.dump(value, handle, allow_nan=False)


def role_analyses(events):
    """What the role's own tools returned. A loaded skill is not one of them."""
    parts = [part for event in events if event.content for part in event.content.parts or []]
    responses = [part.function_response for part in parts if part.function_response]
    analyses = []
    for tool in (item for item in responses if item.name != "load_skill"):
        payload = tool.response.get("structuredContent", {})
        assert not tool.response.get("isError") and payload.get("success") is True, tool.name
        analyses.append(payload["analysis"])
    return analyses


def final_answer(events):
    content = next(
        event.content
        for event in reversed(events)
        if event.content and any(part.text for part in event.content.parts or [])
    )
    return content.model_dump(mode="json", exclude_none=True)


class Host:
    """What the operator's side gives the employee: the connection, the rights, the records and the model."""

    def __init__(self, input_file, endpoint):
        self.settings = json.loads(Path(input_file).read_text())
        self.task, self.draft = self.settings["task"], self.settings["draft"]
        self.mode, self.provider = self.settings.get("mode") or "pair", self.settings["provider"]
        self.scope, self.source_calls = self.task["scope"], 0
        self.owner = {key: self.scope[key] for key in ("customerId", "employeeId")}
        self.principal = {"subjectId": self.settings["subjectId"], **self.owner}
        self.backend = MCPClientConfig(
            endpoint=endpoint,
            credential=FileBearerCredential(Path(self.settings["tokenFile"])),
            allow_loopback_http=True,
        )
        log = self.settings.get("eventFile", str(Path(input_file).with_suffix(".events.jsonl")))
        context = {**self.settings["correlation"], "scope": self.scope, "qualification": "fixture"}
        self.events = EventEmitter(
            {**context, "taskRevision": self.task["revision"]},
            {"id": "qa", "version": "0.1.0"},
            create_jsonl_sink(log),
        )
        restarted = [json.dumps(DEFERRED)] if self.mode == "verify_restart" else None
        self.model = ReturningModel(self.provider, restarted or self._script())
        limits = {"maxOutputTokens": 8192, "maxRequests": 16}
        self.models = parse_reference_config(
            scripted_configuration(self.provider, self.owner, **limits)
        )

    def _script(self):
        rules = next(
            source["artifact"]
            for source in self.draft["sourceArtifacts"]
            if source["evidence"]["id"] == "evidence.rules"
        )
        task = {"task_id": self.task["id"], "task_revision": self.task["revision"]}
        # The draft of the task is about one exact result. The employee names it, because others may follow.
        exact = self.draft["disposition"]
        proposal = {
            **task,
            "disposition": {
                **written_disposition(),
                "result_id": exact["observedReport"]["resultRef"]["id"],
                "expires_at": exact["proposal"]["expiresAt"],
            },
            "work_revision": self.draft["work"]["artifact"]["revision"],
        }
        source = {"source_id": rules["id"], "source_revision": rules["revision"]}
        return [
            # A review is prepared from a turn that loaded a procedure, as in real work (#888).
            ("load_skill", {"skill_name": "quality-disposition-preparation"}),
            ("read_quality_inputs", task),
            ("read_quality_source", source),
            ("run_quality_tests", task),
            ("read_quality_report", task),
            ("draft_disposition", proposal),
            (
                "prepare_disposition_review",
                {**proposal, "expected_head": self.settings.get("expectedHead")},
            ),
        ]

    async def _grant(self, who, requested, operation):
        assert who == self.principal and requested == self.scope
        return {
            "subjectId": self.principal["subjectId"],
            "scope": self.scope,
            "policy": self.settings["contextPolicy"],
            "operations": ["read", "write", "assemble", "export", "delete"],
            "revoked": False,
            "expiresAt": self.settings["expiresAt"],
        }

    async def _source_authority(self, evidence, who, requested, operation):
        """The server says whether the source may still be used, each time that it is needed."""
        self.source_calls += 1
        assert who == self.principal and requested == self.scope
        sources = self.draft["sourceArtifacts"]
        artifact = next(item["artifact"] for item in sources if item["evidence"] == evidence)
        reference = {key: artifact[key] for key in ("id", "revision")}
        asked = {"sourceRef": reference, "operation": operation}
        result = await self.call(self.backend, "get_context_source_metadata", asked)
        payload = result.get("structuredContent", {})
        allowed = not result.get("isError") and payload.get("success") is True
        if allowed:
            assert payload["analysis"]["sourceArtifact"]["evidence"] == evidence
        return {
            "subjectId": self.principal["subjectId"],
            "scope": self.scope,
            "allowed": allowed,
            "operations": [operation],
            "evidence": evidence,
            "retentionExpiresAt": self.settings["expiresAt"],
        }

    async def call(self, config, name, arguments):
        return await call_tool(config, name, arguments, events=self.events)

    async def open_runtime(self):
        policy = {
            "version": "0.1.0",
            "contextPolicy": self.settings["contextPolicy"],
            "budget": {"maxItems": 16, "maxBytes": 131072, "maxTokens": 32000},
            "reservedTokens": 8192,
            "maxCountCalls": 64,
            "maxRecords": 100,
            "maxRecordBytes": 131072,
            "maxSourceAgeSeconds": 604800,
            "retention": {"policy": self.settings["retentionPolicy"], "seconds": 3600},
            "ranking": {"id": "lexical", "version": "1"},
        }
        catalog = await ContextCatalog.open(
            Path(self.settings["contextDirectory"]).resolve(),
            self.scope,
            self.principal,
            policy,
            grant_provider=self._grant,
            source_authority=self._source_authority,
        )
        if self.mode == "pair":
            await catalog.put_task(self.task)
            for source in self.draft["sourceArtifacts"]:
                await catalog.put_source(source)
        return await QualityAssuranceRuntime.open(
            catalog,
            self.models,
            backend_config=self.backend,
            events=self.events,
            **self.model.options(),
        )

    def report(self, name):
        phase(
            name,
            self.provider,
            sourceCalls=self.source_calls,
            modelCalls=len(self.model.requests),
            countCalls=self.model.counted,
        )

    def waiting(self):
        return [{"id": self.settings["reviewId"], "revision": "r1"}]


async def restarted(host, runtime):
    """The review is still waiting, and the employee continues without repeating the work."""
    checkpoint = await runtime.catalog.current_checkpoint()
    assert checkpoint["workRefs"] == [host.draft["work"]["artifact"]]
    assert checkpoint["pendingReviewRefs"] == host.waiting()
    restored = await runtime.run("Resume the same review after restart")
    assert restored["status"] == "ready", restored.get("code")
    assert parse_response(final_answer(restored["events"])) == DEFERRED
    assert host.model.key not in json.dumps(host.model.requests)
    return {
        "status": "ready",
        "context": restored["context"]["manifest"],
        "pendingReviewRefs": checkpoint["pendingReviewRefs"],
    }


async def revoked(host, runtime):
    result = await runtime.run("Continue with a revoked source")
    assert result["status"] == "blocked" and host.model.requests == []
    return {"status": "blocked", "modelContacted": False}


async def resumed(host, runtime):
    """An exact approval is carried out once, and needs no model."""
    checkpoint = await runtime.catalog.current_checkpoint()
    assert checkpoint["pendingReviewRefs"] == host.waiting()
    supervisor = ReviewSupervisor(host.backend, client=host.call)
    completed = await supervisor.resume(host.settings["reviewId"])
    assert completed["state"] == "completed" and completed["outcome"]["stored"] is True
    replay = await supervisor.resume(host.settings["reviewId"])
    assert replay["outcome"] == completed["outcome"] and host.model.requests == []
    await runtime.catalog.checkpoint(
        work_refs=checkpoint["workRefs"],
        pending_review_refs=[],
        questions=checkpoint["questions"],
        conflicts=checkpoint["conflicts"],
    )
    pending = (await runtime.catalog.current_checkpoint())["pendingReviewRefs"]
    return {**{key: completed[key] for key in ("state", "outcome")}, "pendingReviewRefs": pending}


async def graded(host, runtime, events, native):
    """Grade the employee's own answer against what the server observed."""
    work = host.draft["work"]
    observed = observe_qa(
        runtime.agent,
        events,
        drafted=host.draft,
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=False,
    )
    context = EvaluationContext.from_trusted_runtime(
        scope=host.scope,
        task_revision=host.task["revision"],
        product_ref=work["artifact"],
        evaluated_at=datetime.now(UTC).isoformat(timespec="milliseconds"),
        source_artifacts=host.draft["sourceArtifacts"],
        observations=observed,
    )
    model = host.models.agent
    candidate = {
        "id": "fixture.qa." + host.provider,
        "version": "r2",
        "model": {
            "provider": host.provider,
            "id": model["model"],
            "revision": model["modelRevision"],
        },
        "runtime": {"id": "google-adk", "version": "2.17.1"},
        "harness": {"id": "shaleyeah-fixture-runner", "version": "0.1.0"},
        "qualification": "fixture",
    }
    profile = load_profile(
        (EVALS / "performance_profile.json").read_bytes(),
        datasets={"qa.reference": (EVALS / "datasets/qa-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("quality-assurance"),
    )
    grade = await grade_case(profile, native, context=context, candidate=candidate)
    assert grade["status"] == "passed", grade["hardFailures"]
    return candidate, grade


async def worked(host, runtime):
    """The whole task: check the data, draft, submit and answer."""
    first = await runtime.run(
        "Check the data, submit the exception for review and give me the work as JSON"
    )
    assert first["status"] == "ready", json.dumps(
        {"inputBytes": ((first.get("context") or {}).get("measurements") or {}).get("inputBytes")}
    )
    events = first["events"]
    analyses = role_analyses(events)
    actual = next(item for item in analyses if "disposition" in item)
    pending = next(item for item in analyses if item.get("state") == "awaiting-review")
    assert all(actual[key] == host.draft[key] for key in ("work", "disposition"))
    checkpoint = await runtime.catalog.current_checkpoint()
    assert checkpoint["workRefs"] == [host.draft["work"]["artifact"]]
    assert checkpoint["pendingReviewRefs"] == [{"id": pending["reviewId"], "revision": "r1"}]
    assert host.model.key not in json.dumps(host.model.requests)
    traced = [event.model_dump(mode="json", exclude_none=True) for event in events]
    native = {
        "eval_case_id": "control_observed_pass",
        "responses": [{"response": final_answer(events)}],
        "agent_data": {"turns": [{"events": traced}]},
    }
    host.report("grade")
    candidate, grade = await graded(host, runtime, events, native)
    return {
        **{key: actual[key] for key in ("work", "disposition", "sourceArtifacts")},
        "candidate": candidate,
        "grade": grade,
        "pending": pending,
        "context": first["context"]["manifest"],
        "native": native,
    }


STEPS = {"pair": worked, "verify_restart": restarted, "resume": resumed, "revoked": revoked}
PHASES = {"verify_restart": "restart", "resume": "resume", "revoked": "revoked"}


async def main():
    input_file, output_file, endpoint = sys.argv[1:]
    host = Host(input_file, endpoint)
    host.report("runtime-open")
    runtime = await host.open_runtime()
    try:
        host.report(PHASES.get(host.mode, "native-run"))
        write_output(output_file, await STEPS[host.mode](host, runtime))
    finally:
        host.report("cleanup")
        await runtime.close()


if __name__ == "__main__":
    phase("imports-complete")
    asyncio.run(main())
    phase("completed")
