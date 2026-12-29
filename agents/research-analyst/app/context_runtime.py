"""The Research Analyst on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import RESEARCH_ANALYST


class ResearchAnalystRuntime(RoleRuntime):
    role = RESEARCH_ANALYST
