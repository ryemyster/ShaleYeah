"""Start the Geologist as a service that people can talk to: `python -m app.service`.

The conversation rules, sign-in and both entry points come from the shared employee runtime.
This file only binds them to the Geologist's own agent, model and Geowiz connection.
"""

import os

from shaleyeah_employee.service.local_host import LocalService, load_local_service, serve
from shaleyeah_mcp import call_tool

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
    serve(load_service(settings, config, host_credential_options(config)))


if __name__ == "__main__":
    main()
