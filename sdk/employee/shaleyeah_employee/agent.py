"""Build and open an employee from what is special about its role.

A role package supplies an `EmployeeRole` and a function that lists its instruction and tools.
The limits, events, context, credentials and attached tools are connected here, so a role cannot
leave one out by accident and a change to them is made once.
"""

from __future__ import annotations

import dataclasses
import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, ClassVar

from google.adk.agents import Agent
from shaleyeah_mcp import MCPClientConfig, MCPClientError, missing_credential
from shaleyeah_mcp.events import load_jsonl_emitter

from .credentials import (
    bearer_credential,
    credential_resolver_from_config,
    model_credential_resolver,
)
from .events import EmployeeEvents
from .models import ConfiguredModel, begin_model_budget, enforce_model_budget, read_private_config
from .native import EmployeeRuntime
from .review import EmployeeReviewSupervisor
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


def _hooks(profile: Any, context: Any, observer: EmployeeEvents | None, own: Callable) -> dict[str, Any]:
    """ADK calls the hooks of one kind in order and stops at the first that answers or fails."""

    def check_budget(callback_context, llm_request):
        if profile:
            enforce_model_budget(profile, callback_context, llm_request)

    def shared(source: Any, name: str) -> list[Callable]:
        return [getattr(source, name)] if source is not None else []

    return {
        "before_agent_callback": [
            *shared(observer, "before_agent"), begin_model_budget, *own("before_agent_callback"),
        ],
        "after_agent_callback": [*shared(observer, "after_agent"), *own("after_agent_callback")],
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
        "after_tool_callback": [
            *shared(context, "after_tool"),
            *shared(observer, "after_tool"),
            *own("after_tool_callback"),
        ],
        "on_tool_error_callback": [*shared(observer, "tool_error"), *own("on_tool_error_callback")],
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

    hooks = _hooks(profile, context, observer, own)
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
        backend = backend_config or role.backend()
        if memory is not None:
            catalog.use_memory(memory)

        def agent(settings, **options):
            created = role.create_agent(settings, **options)
            hooks, events = options["context_hooks"], options["events"]
            return attach_tools(created, tool_bindings, hooks, events, role.attached_rules)

        return await super().open(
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
