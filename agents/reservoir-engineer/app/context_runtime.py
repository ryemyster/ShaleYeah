"""The Reservoir Engineer on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import RESERVOIR_ENGINEER


class ReservoirEngineerRuntime(RoleRuntime):
    role = RESERVOIR_ENGINEER
