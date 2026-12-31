"""Native ADK runner/session adapter for one authenticated, scoped employee task."""

from __future__ import annotations

import copy
import fcntl
import hashlib
import inspect
import os
import re
from contextlib import aclosing

from google.adk.apps import App
from google.adk.flows.llm_flows.functions import REQUEST_CONFIRMATION_FUNCTION_CALL_NAME
from google.adk.models.llm_response import LlmResponse
from google.adk.runners import Runner
from google.adk.sessions import DatabaseSessionService
from google.adk.sessions.base_session_service import GetSessionConfig, ListSessionsResponse
from google.genai import types
from shaleyeah_mcp import MCPClientError

from .answer_guard import check_turn, own_words, shown
from .context import LESSON, SKILL_PREFIX, ContextError, _guard, canonical, private_file
from .events import EmployeeEvents, skill_references
from .models import (
    ConfiguredModel,
    ModelProviderError,
    resolve_file_credential,
    resolve_profile_secrets,
)
from .skills import EmployeeSkills
from .tool_arguments import about_task, name_task

_DEFAULT_CREDENTIAL_GUARD = object()
_MAX_SOURCES = 16


def _request_hash(request):
    return hashlib.sha256(
        canonical(
            {
                "request": request.model_dump_json(exclude_none=True),
                "usesTools": bool(request.tools_dict),
            }
        )
    ).hexdigest()


def _progress(event):
    """What a person may see while a turn runs: which step, never its arguments or data."""
    steps = []
    for call in event.get_function_calls():
        if call.name != REQUEST_CONFIRMATION_FUNCTION_CALL_NAME:
            steps.append({"type": "tool", "name": call.name, "state": "started"})
    for reply in event.get_function_responses():
        failed = bool((reply.response or {}).get("isError"))
        steps.append(
            {"type": "tool", "name": reply.name, "state": "failed" if failed else "finished"}
        )
    if text := _answer(event):
        steps.append({"type": "message", "text": text})
    return steps


def _answer(event):
    parts = event.content.parts if event.content and event.content.role == "model" else None
    return "".join(part.text for part in parts or [] if part.text and not part.thought)


def last_answer(events):
    """The words that end a turn, or nothing."""
    return next(filter(None, map(_answer, reversed(events))), None)


def _needs_review(events):
    """The model asked to run a protected action. Chat cannot confirm it: the reviewer decides
    in the review system, and the executing backend checks that decision."""
    return any(
        call.name == REQUEST_CONFIRMATION_FUNCTION_CALL_NAME
        for event in events
        for call in event.get_function_calls()
    )


def _name_sources(request):
    """Shorten what the model gets again: the context of the same request holds the full record of each source,
    so a tool result only has to name them. The stored turn keeps the whole result, as proof."""

    def reference(source):
        return {name: source["artifact"][name] for name in ("id", "revision")}

    for content in request.contents:
        for part in content.parts or []:
            result = (part.function_response and part.function_response.response) or {}
            # The same results that `after_tool` keeps as evidence, whose sources were all checked there.
            payload = None if result.get("isError") else result.get("structuredContent")
            analysis = payload.get("analysis") if type(payload) is dict and payload.get("success") is True else None
            if type(analysis) is not dict:
                continue
            if analysis.get("sourceArtifact"):
                analysis["sourceArtifact"] = reference(analysis["sourceArtifact"])
            if "sourceArtifacts" in analysis:
                analysis["sourceArtifacts"] = [reference(source) for source in analysis["sourceArtifacts"]]


def _distinct_sources(sources):
    """A result may name several sources, each once. All are checked before any is kept."""
    if type(sources) is not list or len(sources) > _MAX_SOURCES:
        raise ContextError("source_limit")
    try:
        identities = {(item["artifact"]["id"], item["artifact"]["revision"]) for item in sources}
    except (KeyError, TypeError):
        raise ContextError("invalid_contract") from None
    if len(identities) != len(sources):
        raise ContextError("source_binding_mismatch")
    return sources


class ScopedSessions(DatabaseSessionService):
    """Framework identifiers select a session only after business authority succeeds."""

    def __init__(self, file, catalog, app_name, user_id, session_id, event_guard):
        super().__init__(db_url="sqlite+aiosqlite:///" + str(file), echo=False)
        self.catalog = catalog
        self.identity = {"app_name": app_name, "user_id": user_id, "session_id": session_id}
        self.event_guard = event_guard

    async def _gate(self, operation, app_name, user_id, session_id=None):
        if (
            app_name != self.identity["app_name"]
            or user_id != self.identity["user_id"]
            or (session_id is not None and session_id != self.identity["session_id"])
        ):
            raise ContextError("scope_mismatch")
        await self.catalog._authorize(operation)

    @staticmethod
    def _state(value):
        if type(value) is not dict or any(
            key
            not in {
                "taskRevision",
                "contextManifestRef",
                "contextArtifactRefs",
                "nativeEventCount",
                "temp:model_requests",
                "temp:context_blocked",
            }
            for key in value
        ):
            raise ContextError("invalid_session_state")
        _guard(value)

    async def create_session(self, *, app_name, user_id, state=None, session_id=None):
        if session_id is None:
            raise ContextError("scope_mismatch")
        await self._gate("write", app_name, user_id, session_id)
        self._state(state or {})
        return await super().create_session(
            app_name=app_name, user_id=user_id, state=state, session_id=session_id
        )

    async def get_session(self, *, app_name, user_id, session_id, config=None):
        await self._gate("read", app_name, user_id, session_id)
        # A current catalog check happens before SQLite materializes even session metadata.
        _, _, _, omitted = await self.catalog._snapshot()
        # An earlier answer may rest on a memory that is gone. That answer stays hidden, and the
        # task goes on; losing this task's own evidence still stops it.
        if any(item["reason"] != "memory_unavailable" for item in omitted):
            raise ContextError("history_unavailable")
        metadata = await super().get_session(
            app_name=app_name,
            user_id=user_id,
            session_id=session_id,
            config=GetSessionConfig(num_recent_events=0),
        )
        if metadata is None:
            return None
        self._state(metadata.state)
        task = await self.catalog._task()
        if metadata.state.get("taskRevision") != task["revision"]:
            raise ContextError("revision_mismatch")
        # Native metadata contains only IDs/revisions. Older history/backup references
        # must still resolve before the second read loads any conversation content.
        await self.catalog.authorize_history(metadata.state.get("contextArtifactRefs", []))
        if config and config.num_recent_events == 0:
            return metadata
        return await super().get_session(
            app_name=app_name, user_id=user_id, session_id=session_id, config=config
        )

    async def list_sessions(self, *, app_name, user_id=None):
        await self._gate("read", app_name, user_id)
        session = await self.get_session(
            **self.identity, config=GetSessionConfig(num_recent_events=0)
        )
        return ListSessionsResponse(sessions=[session] if session else [])

    async def append_event(self, session, event):
        await self._gate("write", session.app_name, session.user_id, session.id)
        self._state(event.actions.state_delta)
        await self.catalog.authorize_history(session.state.get("contextArtifactRefs", []))
        count = session.state.get("nativeEventCount", 0)
        if type(count) is not int or count >= self.catalog.policy["maxRecords"]:
            raise ContextError("record_limit")
        event.actions.state_delta["nativeEventCount"] = count + 1
        await self.event_guard(event.model_dump(mode="json", exclude_none=True))
        return await super().append_event(session, event)

    async def delete_session(self, *, app_name, user_id, session_id):
        await self._gate("delete", app_name, user_id, session_id)
        return await super().delete_session(
            app_name=app_name, user_id=user_id, session_id=session_id
        )


def _held(on_progress):
    """The steps of a turn without the model's words. A person must not read an answer before it was checked."""

    async def publish(step):
        if step["type"] != "message":
            await on_progress(step)

    return publish


class EmployeeRuntime:
    """Owns a catalog and one native session; no new reasoning/orchestration loop."""

    answer_check = "mark"
    """What a person sees of an unsupported answer. See `answer_guard.MODES`. The host may change it."""
    answer_rules = None

    @classmethod
    async def open(
        cls,
        catalog,
        config,
        *,
        agent_factory,
        app_prefix,
        backend_config,
        credential_guard=_DEFAULT_CREDENTIAL_GUARD,
        resolve_credential=resolve_file_credential,
        adapter_factory=None,
        events=None,
    ):
        if (
            not callable(agent_factory)
            or not isinstance(app_prefix, str)
            or not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", app_prefix)
        ):
            raise ContextError("invalid_configuration")
        self = cls()
        self.catalog, self.config = catalog, copy.deepcopy(config)
        config = self.config
        self._host_content_guard = catalog.content_guard
        self._backend = backend_config
        self._credential_guard = (
            backend_config.credential
            if credential_guard is _DEFAULT_CREDENTIAL_GUARD
            else credential_guard
        )
        self._resolve, self._events = (
            resolve_credential,
            EmployeeEvents(events, config.agent) if events else None,
        )
        self._running, self._packet, self._count_calls = False, None, 0
        self._sealed_request, self._manifests, self._skills = None, [], []
        if any(
            profile["owner"] != {key: catalog.scope[key] for key in ("customerId", "employeeId")}
            for profile in (config.agent, config.synthesis)
        ):
            raise ContextError("scope_mismatch")
        if catalog.policy["reservedTokens"] < config.agent["limits"]["maxOutputTokens"]:
            raise ContextError("invalid_configuration")
        await catalog._authorize("read")
        await catalog._authorize("write")
        self.app_name = app_prefix + "_" + catalog.namespace[:24]
        self.user_id = "principal-" + hashlib.sha256(canonical(catalog.principal)).hexdigest()[:32]
        self.session_id = "task-" + catalog.namespace[:32]
        self._lock = os.open(
            private_file(catalog.root, "runtime-" + catalog.namespace + ".lock"),
            os.O_RDWR | os.O_NOFOLLOW,
        )
        try:
            fcntl.flock(self._lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(self._lock)
            raise ContextError("writer_unavailable") from None
        try:
            self.sessions = ScopedSessions(
                private_file(catalog.root, "sessions.sqlite"),
                catalog,
                self.app_name,
                self.user_id,
                self.session_id,
                self.guard_content,
            )
            options = {
                "backend_config": self._backend,
                "resolve_credential": resolve_credential,
                "events": events,
                "context_hooks": self,
            }
            if adapter_factory is not None:
                options["adapter_factory"] = adapter_factory
            self.agent = agent_factory(config, **options)
            self.model = self.agent.model
            if (
                self.agent.include_contents != "none"
                or not isinstance(self.model, ConfiguredModel)
                or self.model._request_guard != self.before_dispatch
            ):
                raise ContextError("invalid_context_factory")
            for field, required in (
                ("before_model_callback", self.before_model),
                ("after_tool_callback", self.after_tool),
            ):
                callbacks = getattr(self.agent, field)
                if required not in (callbacks if isinstance(callbacks, list) else [callbacks]):
                    raise ContextError("invalid_context_factory")
            self.runner = Runner(
                app=App(name=self.app_name, root_agent=self.agent), session_service=self.sessions
            )
            catalog.content_guard = self.guard_content
            return self
        except BaseException:
            if hasattr(self, "sessions"):
                await self.sessions.close()
            os.close(self._lock)
            raise

    async def guard_content(self, value):
        _guard(value)
        serialized = canonical(value).decode()
        if len(serialized.encode()) > self.catalog.policy["maxRecordBytes"]:
            raise ContextError("record_limit")
        if self._host_content_guard is not None:
            guarded = self._host_content_guard(copy.deepcopy(value))
            if inspect.isawaitable(guarded):
                await guarded
        try:
            for profile in (self.config.agent, self.config.synthesis):
                if profile["credentialRef"] and profile["credentialRef"] in serialized:
                    raise ContextError("secret_in_context")
            # The remote synthesis key belongs to the executing tool, not this employee.
            secrets = await resolve_profile_secrets(self.config.agent, self._resolve)
            if any(secret in serialized for secret in secrets):
                raise ContextError("secret_in_context")
            if self._credential_guard is not None:
                key = await self._credential_guard()
                if not isinstance(key, str) or not key:
                    raise ContextError("credential_unavailable")
                if key in serialized:
                    raise ContextError("secret_in_context")
        except ContextError:
            raise
        except Exception:
            raise ContextError("credential_unavailable") from None

    async def _count(self, request):
        self._count_calls += 1
        if self._count_calls > self.catalog.policy["maxCountCalls"]:
            raise ContextError("counter_budget")
        await self.guard_content(request.model_dump(mode="json", exclude_none=True))
        return await self.model.count_tokens(request)

    async def before_model(self, callback_context, llm_request):
        prepared = self.model.prepare_request(llm_request)
        _name_sources(prepared)
        # Kept for a review that the model asks for next: the reviewer sees what the model could read.
        self._skills = [
            skill
            for tool in self.agent.tools
            if isinstance(tool, EmployeeSkills)
            for skill in tool.loaded(callback_context.invocation_id)
        ]
        packet = await self.catalog.assemble(prepared, self._count, self._skills)
        self._packet = packet
        self._manifests.append(packet["manifest"])
        await self.catalog.record_selection(packet)
        if self._events:
            await self._events.record_context(packet["manifest"])
        if packet["status"] != "ready":
            callback_context.state["temp:context_blocked"] = True
            return LlmResponse(
                content=types.Content(
                    role="model",
                    parts=[
                        types.Part(
                            text="Context blocked; narrow the task or restore permitted current inputs."
                        )
                    ],
                ),
                custom_metadata={
                    "contextBlocked": True,
                    "contextManifestRef": {
                        "id": packet["manifest"]["id"],
                        "revision": packet["manifest"]["revision"],
                    },
                },
            )
        self._sealed_request = _request_hash(packet["request"])
        llm_request.contents = copy.deepcopy(packet["request"].contents)
        llm_request.config = packet["request"].config.model_copy(deep=True)
        llm_request.model = packet["request"].model
        callback_context.state["contextManifestRef"] = {
            "id": packet["manifest"]["id"],
            "revision": packet["manifest"]["revision"],
        }
        previous = callback_context.state.get("contextArtifactRefs", [])
        current = [
            {"id": row["id"], "revision": row["revision"]}
            for body in packet["records"].values()
            if (row := self.catalog._record_metadata(body)) is not None
        ]
        current, _ = self.catalog.lasting(current)
        callback_context.state["contextArtifactRefs"] = sorted(
            {(ref["id"], ref["revision"]): ref for ref in [*previous, *current]}.values(),
            key=lambda ref: (ref["id"], ref["revision"]),
        )

    async def before_dispatch(self, request):
        if self._packet is None or _request_hash(request) != self._sealed_request:
            raise ContextError("revision_mismatch")
        await self.catalog.authorize_packet(self._packet)

    def before_tool(self, tool, args, tool_context):
        """The conversation is about one task, and the runtime knows which."""
        del tool_context
        if self._packet is not None and tool.name in about_task(self.agent.tools):
            name_task(args, self._packet["task"])

    async def after_tool(self, tool, args, tool_context, tool_response):
        """Keep the source, or every source, that a successful tool result rests on."""
        del tool, args, tool_context
        if type(tool_response) is not dict or tool_response.get("isError"):
            return
        payload = tool_response.get("structuredContent", {})
        if type(payload) is not dict or type(analysis := payload.get("analysis")) is not dict:
            return
        if "sourceArtifacts" in analysis and payload.get("success") is True:
            sources = _distinct_sources(analysis["sourceArtifacts"])
        else:
            sources = [analysis["sourceArtifact"]] if analysis.get("sourceArtifact") else []
        for source in sources:
            await self.catalog.put_source(source, expected=self.catalog._head(source["artifact"]["id"]))

    async def run(self, text):
        """One stand-alone turn. Earlier turns are not carried over; `converse` does that."""
        return await self._turn(text)

    async def converse(self, text, *, subject_id, on_progress=None):
        """One turn of a conversation. The finished exchange becomes context for later turns.

        Returns a status, a safe code and the answer. Failures are returned, not raised, so a
        caller never has to interpret vendor or tool errors. Cancelling the task stops the turn.
        """
        reply = {"status": "failed", "code": None, "reply": None, "turnRef": None}
        checks = self.answer_check != "off"
        try:
            result = await self._turn(text, _held(on_progress) if checks and on_progress else on_progress)
            blockers = (result["context"] or {}).get("blockers", [])
            if result["status"] != "ready":
                code = result.get("code") or next((item["code"] for item in blockers), "blocked")
                return {**reply, "status": "blocked", "code": code}
            if _needs_review(result["events"]):
                return {**reply, "status": "review-required", "code": "approval_required"}
            answer = last_answer(result["events"])
            if answer is None:
                return {**reply, "code": "empty_answer"}
            check = check_turn(text, result, answer, self.answer_rules, own_words(self.agent)) if checks else None
            if checks and on_progress:
                await on_progress({"type": "message", "text": shown(answer, check, self.answer_check)})
            kept = await self.catalog.put_turn(
                subject_id=subject_id,
                message=text,
                reply=answer,
                check=check,
                # An answer rests on evidence. Advice may change without hiding earlier answers.
                references=[
                    body["artifact"]
                    for body in result["context"]["records"].values()
                    if body["kind"] != LESSON
                ],
            )
            said = shown(answer, check, self.answer_check)
            return {"status": "completed", "code": None, "reply": said, "turnRef": kept}
        except (ContextError, ModelProviderError, MCPClientError) as error:
            return {**reply, "code": error.code}

    async def load_inputs(self):
        """Get what the task needs before a model is asked. A role that has something to load extends this."""

    async def _turn(self, text, on_progress=None):
        if self._running:
            raise ContextError("writer_unavailable")
        self._running = True
        self._packet, self._count_calls = None, 0
        self._sealed_request, self._manifests, self._skills = None, [], []
        try:
            await self.catalog._authorize("assemble")
            if not isinstance(text, str) or not text.strip():
                raise ContextError("invalid_contract")
            await self.load_inputs()
            session = await self.sessions.get_session(
                app_name=self.app_name, user_id=self.user_id, session_id=self.session_id
            )
            await self.guard_content({"text": text})
            if session is None:
                task = await self.catalog._task()
                session = await self.sessions.create_session(
                    app_name=self.app_name,
                    user_id=self.user_id,
                    session_id=self.session_id,
                    state={"taskRevision": task["revision"]},
                )
            await self.catalog.recall(text)
            for tool in self.agent.tools:
                if hasattr(tool, "prepare_turn"):
                    await tool.prepare_turn()
            message = types.Content(role="user", parts=[types.Part(text=text)])
            async with aclosing(
                self.runner.run_async(
                    user_id=self.user_id, session_id=self.session_id, new_message=message
                )
            ) as stream:
                events = []
                async for event in stream:
                    events.append(event)
                    for step in _progress(event) if on_progress else ():
                        await on_progress(step)
            return {
                "status": self._packet["status"] if self._packet else "blocked",
                "context": self._packet,
                "events": events,
            }
        except ContextError as error:
            return {"status": "blocked", "code": error.code, "context": self._packet, "events": []}
        finally:
            self._running = False

    def observed(self):
        """What the last turn really used, for a host that keeps production records. It names the
        model, the skills and each context by identity, and holds no text."""
        profile = self.config.agent
        skills = {ref["id"]: ref for manifest in self._manifests for ref in skill_references(manifest)}
        return {
            "scope": copy.deepcopy(self.catalog.scope),
            "model": {
                "provider": profile["provider"],
                "id": profile["model"],
                "revision": profile["modelRevision"],
            },
            "skills": [
                {"id": id.removeprefix(SKILL_PREFIX), "revision": ref["revision"]}
                for id, ref in sorted(skills.items())
            ],
            "contextRefs": [{"id": item["id"], "revision": item["revision"]} for item in self._manifests],
        }

    async def delete(self, ref):
        await self.catalog._authorize("delete")
        if self._running:
            raise ContextError("writer_unavailable")
        # Purge native conversation first; a crash may lose history, never resurrect it.
        await self.sessions.delete_session(
            app_name=self.app_name, user_id=self.user_id, session_id=self.session_id
        )
        await self.catalog.delete(ref)

    async def reset_history(self):
        """Authorized history deletion preserves the separate task/checkpoint catalog."""
        if self._running:
            raise ContextError("writer_unavailable")
        await self.sessions.delete_session(
            app_name=self.app_name, user_id=self.user_id, session_id=self.session_id
        )

    async def purge_expired(self):
        await self.reset_history()
        return await self.catalog.purge_expired()

    async def close(self):
        try:
            await self.runner.close()
            await self.sessions.close()
        finally:
            await self.catalog.close()
            os.close(self._lock)
