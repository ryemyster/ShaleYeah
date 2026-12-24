"""The Geologist on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import GEOLOGIST


class GeologistRuntime(RoleRuntime):
    role = GEOLOGIST
