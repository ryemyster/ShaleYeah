"""The Market Analyst on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import MARKET_ANALYST


class MarketAnalystRuntime(RoleRuntime):
    role = MARKET_ANALYST
