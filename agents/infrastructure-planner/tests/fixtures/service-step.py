"""The Infrastructure Planner's own service in its own process; only the model's answers are scripted.

Usage: service-step.py SETTINGS_FILE INFRASTRUCTURE_ENDPOINT. It prints one line when it is ready.
"""

import asyncio
import json
import sys
from pathlib import Path

import uvicorn
from shaleyeah_employee.models import parse_reference_config
from shaleyeah_employee.scripted_models import ScriptedModel, scripted_configuration
from shaleyeah_employee.service.launcher import load_service
from shaleyeah_employee.service.rehearsal import Rehearsal
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig
from shaleyeah_mcp.events import EventEmitter, create_jsonl_sink

from app.context_runtime import InfrastructurePlannerRuntime


async def main():
    settings_file, endpoint = sys.argv[1:]
    settings = json.loads(Path(settings_file).read_text())
    task, root = settings["task"], Path(settings["root"])
    script = [step if isinstance(step, str) else tuple(step) for step in settings["script"]]
    model = ScriptedModel(settings["provider"], script)
    context = {**settings["correlation"], "scope": task["scope"], "taskRevision": task["revision"]}
    options = {
        **model.options(),
        "backend_config": MCPClientConfig(
            endpoint=endpoint,
            credential=FileBearerCredential(Path(settings["tokenFile"])),
            allow_loopback_http=True,
        ),
        "events": EventEmitter(
            {**context, "qualification": "fixture"},
            {"id": "infrastructure", "version": "0.1.0"},
            create_jsonl_sink(str(root / "employee-events.jsonl")),
        ),
    }
    owner = {name: task["scope"][name] for name in ("customerId", "employeeId")}
    config = parse_reference_config(scripted_configuration(settings["provider"], owner))
    rehearsal = Rehearsal(root, task)
    # Every source of the task, counted at one token for each byte (see the README).
    files = rehearsal.save(maxTokens=96000)
    loaded = load_service(InfrastructurePlannerRuntime, files, config, options)
    server = uvicorn.Server(uvicorn.Config(loaded.application, log_level="error", **loaded.listen))
    serving = asyncio.create_task(server.serve())
    while not server.started and not serving.done():
        await asyncio.sleep(0.01)
    print(json.dumps({"url": f"http://127.0.0.1:{rehearsal.port}"}), flush=True)
    try:
        await serving
    finally:
        requests = root / "model-requests.json"
        requests.write_text(json.dumps(model.requests))


asyncio.run(main())
