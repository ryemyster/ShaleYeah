"""The Infrastructure Planner on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import INFRASTRUCTURE_PLANNER


class InfrastructurePlannerRuntime(RoleRuntime):
    role = INFRASTRUCTURE_PLANNER
