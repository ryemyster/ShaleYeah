"""The Reporter on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import REPORTER


class ReporterRuntime(RoleRuntime):
    role = REPORTER
