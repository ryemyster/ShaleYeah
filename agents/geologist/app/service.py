"""Start the Geologist as a service that people can talk to: `python -m app.service`.

The conversation rules, sign-in and both entry points come from the shared employee runtime.
This file only binds them to the Geologist's own agent, model and Geowiz connection.
"""

import os
from pathlib import Path

from shaleyeah_employee.memory import load_employee_memory
from shaleyeah_employee.service.local_host import LocalService, load_local_service, serve
from shaleyeah_employee.tool_bindings import EmployeeToolBindings, load_employee_tool_bindings
from shaleyeah_mcp import FileBearerCredential, MCPClientError, call_tool

from app.context_runtime import GeologistRuntime
from app.geowiz_mcp import _backend_config
from app.host_credentials import host_credential_options
from app.model_provider import read_private_config
from app.review_supervision import ReviewSupervisor


def review_requests(backend, client=call_tool):
    """Geowiz holds the reviews. This reads their state and can neither approve nor save."""
    supervisor = ReviewSupervisor(backend, client=client)

    async def current(task_id):
        del task_id  # Geowiz binds this connection to its one configured review task.
        return [await supervisor.checkpoint()]

    return current


async def _file_credential(owner, reference, purpose):
    """Without a credential resolver, only private files can hold an attached server's token."""
    if not reference.startswith("file:/"):
        raise MCPClientError("authentication_required", "auth_required")
    return await FileBearerCredential(Path(reference.removeprefix("file:")))()


def attached_tools(file, config, options: dict) -> EmployeeToolBindings:
    """The MCP servers that the owner attached. An unsafe file stops startup."""
    resolve = options.get("resolve_credential", _file_credential)
    return load_employee_tool_bindings(file, config.agent["owner"], resolve)


def load_service(settings_file: str, config, options: dict) -> LocalService:
    backend = options.get("backend_config") or _backend_config()

    async def open_runtime(catalog):
        return await GeologistRuntime.open(catalog, config, **{**options, "backend_config": backend})

    return load_local_service(
        settings_file,
        name="geologist",
        owner=config.agent["owner"],
        open_runtime=open_runtime,
        reviews=review_requests(backend),
    )


def main() -> None:
    settings = os.getenv("GEOLOGIST_SERVICE_CONFIG_FILE")
    models = os.getenv("GEOLOGIST_MODEL_CONFIG_FILE")
    if not settings or not models:
        raise SystemExit("Set GEOLOGIST_SERVICE_CONFIG_FILE and GEOLOGIST_MODEL_CONFIG_FILE")
    config = read_private_config(models, eval_profile="eval.geologist")
    options = host_credential_options(config)
    if tools := os.getenv("GEOLOGIST_TOOLS_CONFIG_FILE"):
        options["tool_bindings"] = attached_tools(tools, config, options)
    if memory := os.getenv("GEOLOGIST_MEMORY_CONFIG_FILE"):
        options["memory"] = load_employee_memory(memory, config.agent["owner"])
    serve(load_service(settings, config, options))


if __name__ == "__main__":
    main()
