"""The Legal Analyst on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import LEGAL_ANALYST


class LegalAnalystRuntime(RoleRuntime):
    role = LEGAL_ANALYST
