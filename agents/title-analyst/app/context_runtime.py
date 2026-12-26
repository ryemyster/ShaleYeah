"""The Title Analyst on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import TITLE_ANALYST


class TitleAnalystRuntime(RoleRuntime):
    role = TITLE_ANALYST
