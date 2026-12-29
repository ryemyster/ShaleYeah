"""The Investment Chair on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import INVESTMENT_CHAIR


class InvestmentChairRuntime(RoleRuntime):
    role = INVESTMENT_CHAIR
