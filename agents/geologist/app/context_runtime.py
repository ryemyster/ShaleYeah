"""Geologist factory for the shared native employee runtime."""

from shaleyeah_employee.native import EmployeeRuntime, ScopedSessions
from shaleyeah_employee.tool_bindings import attach_tools

from app.agent import create_geologist_agent
from app.geowiz_mcp import _backend_config, _missing_credential

# What an attached server must never do for this role.
_ATTACHED_RULES = "Never use an attached tool's result to fill a missing LAS value, unit or depth."


class GeologistRuntime(EmployeeRuntime):
    @classmethod
    async def open(
        cls,
        catalog,
        config,
        *,
        backend_config=None,
        tool_bindings=None,
        memory=None,
        **native,
    ):
        """`native` is passed on: resolve_credential, adapter_factory and events."""
        backend = backend_config or _backend_config()
        if memory is not None:
            catalog.use_memory(memory)

        def agent(settings, **options):
            created = create_geologist_agent(settings, **options)
            hooks, events = options["context_hooks"], options["events"]
            return attach_tools(created, tool_bindings, hooks, events, _ATTACHED_RULES)

        return await super().open(
            catalog,
            config,
            agent_factory=agent,
            app_prefix="geologist",
            backend_config=backend,
            credential_guard=None
            if backend.credential is _missing_credential
            else backend.credential,
            **native,
        )


__all__ = ["GeologistRuntime", "ScopedSessions"]
