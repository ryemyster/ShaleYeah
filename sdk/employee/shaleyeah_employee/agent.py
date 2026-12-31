"""Build and open an employee from what is special about its role.

A role package supplies an `EmployeeRole` and a function that lists its instruction and tools.
The limits, events, context, credentials and attached tools are connected here, so a role cannot
leave one out by accident and a change to them is made once.
"""

from __future__ import annotations

import copy
import dataclasses
import os
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, ClassVar

from google.adk.agents import Agent
from google.adk.models import LlmRequest
from google.genai import types
from shaleyeah_contracts import validate_contract
from shaleyeah_mcp import MCPClientConfig, MCPClientError, call_tool, missing_credential
from shaleyeah_mcp.events import load_jsonl_emitter

from .context import ContextError
from .credentials import (
    bearer_credential,
    credential_resolver_from_config,
    model_credential_resolver,
)
from .events import EmployeeEvents
from .models import ConfiguredModel, begin_model_budget, enforce_model_budget, read_private_config
from .native import EmployeeRuntime
from .repeated_calls import RepeatedCalls
from .review import EmployeeReviewSupervisor
from .skills import EmployeeSkills
from .tool_arguments import gather_fields
from .tool_bindings import attach_tools

_RUNTIME_OPTIONS = frozenset({"resolve_credential", "adapter_factory", "events", "context_hooks"})


def _model(profile: Any, runtime: Mapping[str, Any], context: Any) -> ConfiguredModel:
    options = {
        name: runtime[name]
        for name in ("resolve_credential", "adapter_factory")
        if runtime.get(name) is not None
    }
    if context is not None:
        options["request_guard"] = context.before_dispatch
    return ConfiguredModel(profile, **options)


def _hooks(
    profile: Any, context: Any, observer: EmployeeEvents | None, own: Callable, tools: Iterable[Any]
) -> dict[str, Any]:
    """ADK calls the hooks of one kind in order and stops at the first that answers or fails."""

    def check_budget(callback_context, llm_request):
        if profile:
            enforce_model_budget(profile, callback_context, llm_request)

    def shared(source: Any, name: str) -> list[Callable]:
        return [getattr(source, name)] if source is not None else []

    repeated = RepeatedCalls()
    return {
        "before_agent_callback": [
            *shared(observer, "before_agent"), begin_model_budget, repeated.begin, *own("before_agent_callback"),
        ],
        "after_agent_callback": [
            repeated.end, *shared(observer, "after_agent"), *own("after_agent_callback"),
        ],
        # The limit comes first. The event comes last, so it announces only a call that is made.
        "before_model_callback": [
            check_budget,
            *shared(context, "before_model"),
            *own("before_model_callback"),
            *shared(observer, "before_model"),
        ],
        "after_model_callback": [*shared(observer, "after_model"), *own("after_model_callback")],
        "on_model_error_callback": [
            *shared(observer, "model_error"), *own("on_model_error_callback"),
        ],
        "before_tool_callback": [*shared(context, "before_tool"), gather_fields, repeated.before_tool, *own("before_tool_callback")],
        "after_tool_callback": [
            *shared(context, "after_tool"),
            *shared(observer, "after_tool"),
            *own("after_tool_callback"),
        ],
        "on_tool_error_callback": [
            *shared(observer, "tool_error"),
            *[tool.called_as_tool for tool in tools if isinstance(tool, EmployeeSkills)],
            *own("on_tool_error_callback"),
        ],
    }


def build_agent(config: Any, runtime: Mapping[str, Any], **role: Any) -> Agent:
    """Build a role's ADK agent on its configured model, with every shared hook in place.

    `runtime` is what `EmployeeRuntime` passes to a role: `resolve_credential`, `adapter_factory`,
    `events` and `context_hooks`, each optional. `role` holds ADK `Agent` arguments: the name, the
    instruction, the tools and any hooks of the role's own, which run after the safety hooks.
    """
    if unknown := runtime.keys() - _RUNTIME_OPTIONS:
        # An ignored misspelling would silently switch off a safety hook.
        raise TypeError(f"Unknown runtime options: {', '.join(sorted(unknown))}")
    profile = config.agent if config else None
    context, events = runtime.get("context_hooks"), runtime.get("events")
    observer = EmployeeEvents(events, profile) if events is not None else None

    def own(name: str) -> list[Callable]:
        hooks = role.pop(name, None) or []
        return hooks if isinstance(hooks, list) else [hooks]

    hooks = _hooks(profile, context, observer, own, role.get("tools") or ())
    return Agent(
        model=_model(profile, runtime, context),
        # With a runtime, the context catalog chooses what the model sees of earlier turns.
        include_contents="default" if context is None else "none",
        **{name: found or None for name, found in hooks.items()},
        **role,
    )


@dataclass(frozen=True)
class EmployeeRole:
    """What is special about one employee, for the code that every employee shares."""

    name: str
    """The agent's name, such as `geologist`. It also names its stored conversations."""
    settings: str
    """Start of its environment variables: `GEOLOGIST` for `GEOLOGIST_MODEL_CONFIG_FILE`."""
    server: str
    """Start of its tool server's variables: `GEOWIZ` for `GEOWIZ_MCP_URL`."""
    evaluation: str
    """The evaluation that a model must have passed for this role."""
    create_agent: Callable[..., Agent]
    backend: Callable[[], MCPClientConfig]
    supervisor: Callable[[MCPClientConfig], EmployeeReviewSupervisor]
    attached_rules: str
    """What a tool that the owner attached must never do for this role."""
    answer_rules: Path | None = None
    """What an answer of this role may never claim, for the check of answers. The other rules hold for every role."""
    source_tool: str | None = None
    """The server's tool that confirms one source of the task, if tasks of this role name their inputs."""

    def file(self, purpose: str) -> str | None:
        """The private file that the host set for one purpose, such as `MODEL` or `TOOLS`."""
        return os.getenv(f"{self.settings}_{purpose}_CONFIG_FILE")

    def model_config(self, file: str) -> Any:
        return read_private_config(file, eval_profile=self.evaluation)

    def credential_options(self, config: Any) -> dict[str, Any]:
        """Connect the host's credential resolver to the model and the tool server, if it has one.

        Without a resolver, the private files that the profiles name are used. The model profile
        names the owner, so the bearer is always resolved as this employee. Incomplete or
        ambiguous setup stops here instead of falling back to another credential.
        """
        settings = self.file("CREDENTIAL")
        token = f"{self.server}_MCP_ACCESS_TOKEN"
        reference = os.getenv(f"{token}_REF")
        if not settings and not reference:
            return {}
        if not settings or config is None or (reference and os.getenv(f"{token}_FILE")):
            raise MCPClientError("invalid_configuration", "user_action")
        resolver = credential_resolver_from_config(settings)
        owner = config.agent["owner"]
        options = {"resolve_credential": model_credential_resolver(owner, resolver)}
        if reference:
            options["backend_config"] = dataclasses.replace(
                self.backend(), credential=bearer_credential(resolver, owner, reference)
            )
        return options

    def configured_agent(self) -> Agent:
        """The agent that `agents-cli` and ADK's own tools load, from the host's private files."""
        models, events = self.file("MODEL"), self.file("EVENT")
        config = self.model_config(models) if models else None
        return self.create_agent(
            config,
            events=load_jsonl_emitter(events) if events else None,
            **self.credential_options(config),
        )


class RoleRuntime(EmployeeRuntime):
    """The runtime of one role. A role package sets `role`, and may extend the context hooks."""

    role: ClassVar[EmployeeRole]

    @classmethod
    async def open(cls, catalog, config, *, backend_config=None, tool_bindings=None, memory=None, **native):
        """`native` is passed on: resolve_credential, adapter_factory and events."""
        role = cls.role
        events = native.get("events")
        if events is not None and events.context["scope"] != catalog.scope:
            # A record under another task's name would be worse than no answer.
            raise ContextError("scope_mismatch")
        backend = backend_config or role.backend()
        if memory is not None:
            catalog.use_memory(memory)

        def agent(settings, **options):
            created = role.create_agent(settings, **options)
            hooks, events = options["context_hooks"], options["events"]
            return attach_tools(created, tool_bindings, hooks, events, role.attached_rules)

        runtime = await super().open(
            catalog,
            config,
            agent_factory=agent,
            app_prefix=role.name,
            backend_config=backend,
            # Without a bearer there is nothing to look for in the context, and every call to the
            # server is refused anyway.
            credential_guard=None if backend.credential is missing_credential else backend.credential,
            **native,
        )
        runtime._emitter = events
        runtime.answer_rules = role.answer_rules
        return runtime

    async def load_inputs(self):
        """Get the inputs that the task names and that are not here yet, from the role's own server.

        Without them the task is blocked, and a model could not help. An input that the server
        refuses stays missing, so the turn ends with `missing_input`.
        """
        if self.role.source_tool is None:
            return
        for wanted in (await self.catalog._task())["inputs"]:
            if self.catalog._head(wanted["id"]) is not None:
                continue
            reference = {name: wanted[name] for name in ("id", "revision")}
            events = {"events": self._emitter} if self._emitter is not None else {}
            result = await call_tool(
                self._backend, self.role.source_tool, {"sourceRef": reference, "operation": "read"}, **events
            )
            analysis = (result.get("structuredContent") or {}).get("analysis") or {}
            source = analysis.get("sourceArtifact")
            if result.get("isError") or source is None:
                continue
            if any(source["artifact"][name] != reference[name] for name in reference):
                raise ContextError("revision_mismatch")
            await self.catalog.put_source(source, expected=None)

    async def _checkpoint(self, **changes):
        """Replace parts of the task's current state, and keep the rest as it is."""
        current = await self.catalog.current_checkpoint()
        kept = {
            "work_refs": current["workRefs"],
            "pending_review_refs": current["pendingReviewRefs"],
            "questions": current["questions"],
            "conflicts": current["conflicts"],
        }
        await self.catalog.checkpoint(**{**kept, **changes})

    async def record_review(self, receipt):
        """Remember which review belongs to the task. An approval is never kept here: only the server has it."""
        given = receipt if isinstance(receipt, dict) else {}
        pending = given.get("state") == "awaiting-review" and not given.get("grantId")
        # The owner's policy can approve work the moment it is submitted (ADR 0005).
        by_policy = given.get("state") == "approved" and given.get("approver") == "policy"
        if not pending and not by_policy:
            raise ContextError("invalid_review_checkpoint")
        await self._checkpoint(pending_review_refs=[{"id": receipt["reviewId"], "revision": "r1"}])

    async def review_context(self, work):
        """The evidence and draft that this exact review is about, with the rights checked now."""
        validate_contract(work, {"expectedScope": self.catalog.scope})
        unreviewed = work["review"] == {"status": "unreviewed", "decisionRefs": []}
        if work["status"] != "ready_for_review" or not unreviewed:
            raise ContextError("invalid_draft")
        if (await self.catalog.current_checkpoint())["conflicts"]:
            raise ContextError("unresolved_conflict")
        draft = work["artifact"]
        if self.catalog.revision_used(work):
            raise ContextError("revision_in_use")
        await self.catalog.put_work(work, expected=self.catalog._head(draft["id"]))
        await self._checkpoint(work_refs=[draft])
        packet = await self._select(f"Prepare the private review context of the {self.role.name}")
        # The turn's own record names this context, so that a scorecard finds the version behind a decision.
        self._manifests.append(packet["manifest"])
        await self.catalog.record_selection(packet)
        await self.catalog.authorize_packet(packet)
        return copy.deepcopy(packet["manifest"])

    async def _select(self, text):
        """What the model would see for this text, within the budget, or an error."""
        contents = [types.Content(role="user", parts=[types.Part(text=text)])]
        request = LlmRequest(model=self.config.agent["model"], contents=contents)
        prepared = self.model.prepare_request(request)
        packet = await self.catalog.assemble(prepared, self._count, self._skills)
        if packet["status"] != "ready":
            raise ContextError("context_blocked")
        return packet
