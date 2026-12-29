"""The Development Planner on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import DEVELOPMENT_PLANNER


class DevelopmentPlannerRuntime(RoleRuntime):
    role = DEVELOPMENT_PLANNER
