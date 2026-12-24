"""Start any employee as a service that people can talk to.

A role package calls `launch` with its runtime class. The host's private files, named in the
environment, supply the rest. A missing or unsafe one stops startup.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

from shaleyeah_mcp import FileBearerCredential, MCPClientError
from shaleyeah_mcp.events import load_jsonl_emitter

from ..agent import EmployeeRole, RoleRuntime
from ..memory import load_employee_memory
from ..review import EmployeeReviewSupervisor
from ..tool_bindings import load_employee_tool_bindings
from .local_host import LocalService, load_local_service, serve


def review_requests(supervisor: EmployeeReviewSupervisor) -> Callable[[str], Awaitable[list[dict[str, Any]]]]:
    """The tool server holds the reviews. This reads their state and can neither approve nor save."""

    async def current(task_id: str) -> list[dict[str, Any]]:
        del task_id  # The server binds this connection to its one configured review task.
        return [await supervisor.checkpoint()]

    return current


async def file_credential(owner: dict[str, str], reference: str, purpose: str) -> str:
    """Without a credential resolver, only private files can hold an attached server's token."""
    if not reference.startswith("file:/"):
        raise MCPClientError("authentication_required", "auth_required")
    return await FileBearerCredential(Path(reference.removeprefix("file:")))()


def load_service(
    runtime: type[RoleRuntime], settings_file: str, config: Any, options: dict[str, Any]
) -> LocalService:
    """Build the service. `options` are the ones that `RoleRuntime.open` accepts."""
    role = runtime.role
    backend = options.get("backend_config") or role.backend()

    async def open_runtime(catalog):
        return await runtime.open(catalog, config, **{**options, "backend_config": backend})

    return load_local_service(
        settings_file,
        name=role.name,
        owner=config.agent["owner"],
        open_runtime=open_runtime,
        reviews=review_requests(role.supervisor(backend)),
    )


def _host_options(role: EmployeeRole, config: Any) -> dict[str, Any]:
    """Credentials, events, attached tools and memory, as far as the host configured them."""
    options, owner = role.credential_options(config), config.agent["owner"]
    if events := role.file("EVENT"):
        options["events"] = load_jsonl_emitter(events)
    if tools := role.file("TOOLS"):
        resolve = options.get("resolve_credential", file_credential)
        options["tool_bindings"] = load_employee_tool_bindings(tools, owner, resolve)
    if memory := role.file("MEMORY"):
        options["memory"] = load_employee_memory(memory, owner)
    return options


def launch(runtime: type[RoleRuntime]) -> None:
    role = runtime.role
    settings, models = role.file("SERVICE"), role.file("MODEL")
    if not settings or not models:
        prefix = role.settings
        raise SystemExit(f"Set {prefix}_SERVICE_CONFIG_FILE and {prefix}_MODEL_CONFIG_FILE")
    config = role.model_config(models)
    serve(load_service(runtime, settings, config, _host_options(role, config)))
