"""The Economist on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import ECONOMIST


class EconomistRuntime(RoleRuntime):
    role = ECONOMIST
