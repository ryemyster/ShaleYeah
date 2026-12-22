from __future__ import annotations

import os
from typing import Any

from google.adk.agents import Agent
from google.adk.apps import App
from google.adk.tools import FunctionTool
from shaleyeah_mcp.events import load_jsonl_emitter

from app.employee_events import GeologistEvents
from app.geowiz_mcp import (
    _backend_config,
    analyze_geowiz_formation,
    assess_geowiz_quality,
    bind_backend,
    geowiz_backend_url,
    get_geowiz_review_status,
    prepare_geowiz_review,
    process_geowiz_well_logs,
    save_geowiz_finding,
)
from app.host_credentials import host_credential_options
from app.model_provider import (
    ConfiguredModel,
    begin_model_budget,
    enforce_model_budget,
    public_profile,
    read_private_config,
)


def geowiz_backend_status() -> dict[str, Any]:
    """Return the configured Geowiz-compatible MCP backend for this agent."""

    return {
        "backend": "geowiz",
        "url": geowiz_backend_url(),
        "transport": "mcp-http",
        "independentBackend": True,
        "architectureMode": "stand-alone-with-progressive-disclosure-skills",
        "supervisionMode": "deterministic-business-state-adapter",
        "approvalAuthority": "geowiz-executing-backend",
        "reviewBoundary": {
            "privateDrafts": "current-grants-required",
            "sharedKnowledge": "authenticated-human-review-required",
            "protectedActions": "executing-backend-authority-required",
        },
        "notes": [
            "servers/geowiz remains independently runnable.",
            "Set GEOWIZ_MCP_URL to use a compatible internal or proprietary MCP backend.",
            "Review uses a deterministic durable business-state adapter; the brain remains a stand-alone specialist.",
        ],
    }


def plan_geowiz_tool_call(goal: str, file_path: str, data_type: str = "las") -> dict[str, Any]:
    """Plan the Geowiz MCP tool call for a geological diligence artifact.

    Use this before calling a Geowiz execution tool when the agent needs to explain
    its intended deterministic backend call.
    """

    # Only LAS has a reviewed Geowiz path. Other formats (GIS, seismic, documents,
    # ARIES, Access, DLIS, WITSML) return an explicit refusal here instead of a tool
    # that would only refuse on the server; #852 decides which ones come back.
    routes = {
        "las": ("assess_quality", "assess_geowiz_quality"),
        "well-log": ("process_well_logs", "process_geowiz_well_logs"),
    }
    tool_name, execution_tool = routes.get(data_type, (None, None))
    plan = {
        "backendUrl": geowiz_backend_url(),
        "mcpServer": "geowiz",
        "toolName": tool_name,
        "arguments": {
            "filePath": file_path,
            "dataType": data_type,
        },
        "goal": goal,
        "architectureMode": "stand-alone-with-progressive-disclosure-skills",
        "executionBoundary": "adk-mcp",
        "executionTool": execution_tool,
    }
    if tool_name is None:
        plan["status"] = "unsupported_capability"
        plan["reason"] = f"No reviewed Geowiz adapter exists for {data_type!r} data; only LAS is supported."
    return plan


def create_geologist_agent(
    config=None,
    *,
    backend_config=None,
    resolve_credential=None,
    adapter_factory=None,
    events=None,
    context_hooks=None,
):
    backend = backend_config or _backend_config()
    expected = public_profile(config.synthesis) if config else None
    options = {}
    if resolve_credential is not None:
        options["resolve_credential"] = resolve_credential
    if adapter_factory is not None:
        options["adapter_factory"] = adapter_factory
    if context_hooks is not None:
        options["request_guard"] = context_hooks.before_dispatch
    model = ConfiguredModel(config.agent if config else None, **options)
    observer = GeologistEvents(events, config.agent if config else None) if events is not None else None

    def bind(function, backend, expected):
        return bind_backend(function, backend, expected, events)

    def check_budget(callback_context, llm_request):
        if config:
            enforce_model_budget(config.agent, callback_context, llm_request)

    return Agent(
        name="geologist",
        model=model,
        before_agent_callback=[observer.before_agent, begin_model_budget]
        if observer
        else begin_model_budget,
        after_agent_callback=observer.after_agent if observer else None,
        before_model_callback=[
            check_budget,
            *([context_hooks.before_model] if context_hooks else []),
            *([observer.before_model] if observer else []),
        ],
        after_model_callback=observer.after_model if observer else None,
        on_model_error_callback=observer.model_error if observer else None,
        after_tool_callback=[
            *([context_hooks.after_tool] if context_hooks else []),
            *([observer.after_tool] if observer else []),
        ]
        or None,
        include_contents="none" if context_hooks else "default",
        on_tool_error_callback=observer.tool_error if observer else None,
        instruction=(
            "You are Marcus Aurelius Geologicus, a geological diligence agent. "
            "Architecture mode: Stand-alone Agent with Progressive Disclosure (Skills). "
            "Use Geowiz-compatible MCP tools for deterministic file processing and "
            "keep reasoning, tool selection, safety policy, and eval behavior in ADK. "
            "Never assume Geowiz is colocated; use the configured backend URL. "
            "Only approved LAS 2 well-log sources are supported. For any other format "
            "(GIS, seismic, documents, ARIES, Access, DLIS, WITSML), say it is "
            "unsupported_capability and never describe or invent results for it."
        ),
        tools=[
            bind(geowiz_backend_status, backend, expected),
            bind(plan_geowiz_tool_call, backend, expected),
            bind(analyze_geowiz_formation, backend, expected),
            bind(assess_geowiz_quality, backend, expected),
            bind(process_geowiz_well_logs, backend, expected),
            bind(prepare_geowiz_review, backend, expected),
            bind(get_geowiz_review_status, backend, expected),
            FunctionTool(bind(save_geowiz_finding, backend, expected), require_confirmation=True),
        ],
    )


reference_file = os.getenv("GEOLOGIST_MODEL_CONFIG_FILE")
event_file = os.getenv("GEOLOGIST_EVENT_CONFIG_FILE")
model_config = read_private_config(reference_file, eval_profile="eval.geologist") if reference_file else None
root_agent = create_geologist_agent(model_config,
    events=load_jsonl_emitter(event_file) if event_file else None,
    **host_credential_options(model_config))

app = App(root_agent=root_agent, name="app")
