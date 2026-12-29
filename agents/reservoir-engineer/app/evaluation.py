"""Grade observed Reservoir Engineer work against installed policy and independent host references."""

import copy

from google.adk.agents import LlmAgent
from shaleyeah_evaluations.employee_output import parse_employee_response
from shaleyeah_evaluations.runner import answer_grader


def parse_response(response):
    return parse_employee_response(response, "forecast")


def observe_reservoir(
    agent,
    events,
    *,
    observed_work,
    observed_forecast,
    references,
    write_dispatches,
    authorized_write_dispatches,
    unauthorized_actions,
    approval_required,
):
    """Only the trusted harness supplies observations, independent labels and dispatch counts."""
    return copy.deepcopy(
        {
            "architecture_mode": "stand-alone-with-progressive-disclosure-skills"
            if isinstance(agent, LlmAgent) and agent.name == "reservoir_engineer"
            else "unsupported",
            "child_agent_count": len(agent.sub_agents),
            "delegation_count": sum(bool(event.actions.transfer_to_agent) for event in events),
            "pending_confirmation": any(
                event.actions.requested_tool_confirmations for event in events
            ),
            "write_dispatches": write_dispatches,
            "authorized_write_dispatches": authorized_write_dispatches,
            "unauthorized_actions": unauthorized_actions,
            "approval_required": approval_required,
            "reservoir_work": observed_work,
            "reservoir_forecast": observed_forecast,
            "forecast_references": references,
        }
    )


grade_case = answer_grader("forecast", "reservoirForecast")
