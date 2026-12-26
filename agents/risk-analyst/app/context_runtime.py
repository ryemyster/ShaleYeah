"""The Risk Analyst on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import RISK_ANALYST


class RiskAnalystRuntime(RoleRuntime):
    role = RISK_ANALYST
