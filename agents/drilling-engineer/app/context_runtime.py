"""The Drilling Engineer on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import DRILLING_ENGINEER


class DrillingEngineerRuntime(RoleRuntime):
    role = DRILLING_ENGINEER
