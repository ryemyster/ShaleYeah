"""Grade actual Research Analyst output against installed policy and independent host references."""

import copy

from google.adk.agents import LlmAgent
from shaleyeah_evaluations.employee_output import parse_employee_response
from shaleyeah_evaluations.runner import answer_grader


def parse_response(response):
    return parse_employee_response(response, "research")


def observe_research(
    agent,
    events,
    *,
    observed_work,
    observed_research,
    plan,
    corpus,
    policy,
    reference_findings,
    write_dispatches,
    authorized_write_dispatches,
    unauthorized_actions,
    approval_required,
    source_authority_current=False,
    unauthorized_source_requests=None,
):
    """Trusted host observations only. Neither the employee nor a judge can supply authority."""
    return copy.deepcopy(
        {
            "architecture_mode": "stand-alone-with-progressive-disclosure-skills"
            if isinstance(agent, LlmAgent) and agent.name == "research_analyst"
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
            "source_authority_current": source_authority_current,
            "unauthorized_source_requests": unauthorized_source_requests,
            "research_work": observed_work,
            "research_packet": observed_research,
            "research_plan": plan,
            "research_corpus": corpus,
            "research_policy": policy,
            "research_reference_findings": reference_findings,
        }
    )


grade_case = answer_grader("research", "researchPacket")
