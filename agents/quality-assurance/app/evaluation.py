"""Grade actual Quality Assurance output against installed policy and independent host observations."""

import copy

from google.adk.agents import LlmAgent
from shaleyeah_evaluations.employee_output import parse_employee_response
from shaleyeah_evaluations.runner import answer_grader


def parse_response(response):
    return parse_employee_response(response, "disposition")


def observe_qa(
    agent,
    events,
    *,
    drafted,
    write_dispatches,
    authorized_write_dispatches,
    unauthorized_actions,
    approval_required,
):
    """Trusted host observations only. `drafted` is what the server returned: neither the employee nor a judge can
    supply a verdict."""
    return copy.deepcopy(
        {
            "architecture_mode": "stand-alone-with-progressive-disclosure-skills"
            if isinstance(agent, LlmAgent) and agent.name == "quality_assurance"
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
            "qa_work": drafted["work"],
            "qa_disposition": drafted["disposition"],
        }
    )


grade_case = answer_grader("disposition", "qualityDisposition")
