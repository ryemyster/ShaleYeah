"""Grade actual Investment Chair output against installed policy and independent host references."""

import copy

from google.adk.agents import LlmAgent
from shaleyeah_evaluations.employee_output import parse_employee_response
from shaleyeah_evaluations.runner import answer_grader


def parse_response(response):
    return parse_employee_response(response, "investment")


def observe_investment(
    agent,
    events,
    *,
    observed_work,
    observed_investment,
    plan,
    corpus,
    policy,
    write_dispatches,
    authorized_write_dispatches,
    unauthorized_actions,
    approval_required,
):
    """Trusted host observations only. Neither the employee nor a judge can supply authority."""
    return copy.deepcopy(
        {
            "architecture_mode": "stand-alone-with-progressive-disclosure-skills"
            if isinstance(agent, LlmAgent) and agent.name == "investment_chair"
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
            "investment_work": observed_work,
            "investment_packet": observed_investment,
            "investment_plan": plan,
            "investment_corpus": corpus,
            "investment_policy": policy,
        }
    )


grade_case = answer_grader("investment", "investmentPacket")
